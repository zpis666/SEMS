package com.sems.module.order.rules;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.MaskUtils;
import com.sems.common.NoGenerator;
import com.sems.config.SemsProperties;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.order.rules.OrderPayloads.BorrowPayload;
import com.sems.module.order.rules.OrderPayloads.LostPayload;
import com.sems.module.order.rules.OrderPayloads.OrderRefPayload;
import com.sems.module.order.rules.OrderPayloads.ReturnPayload;
import com.sems.module.order.rules.OrderPayloads.StartUsePayload;
import com.sems.module.station.mapper.StationMapper;
import com.sems.push.PushMessage;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import com.sems.stock.StockAdjust;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

import static com.sems.module.order.rules.OrderRules.ATTR_ORDER;
import static com.sems.module.order.rules.OrderRules.ATTR_ORDER_NO;
import static com.sems.module.order.rules.OrderRules.pushOrder;
import static com.sems.module.order.rules.OrderRules.requireEnabledStation;
import static com.sems.module.order.rules.OrderRules.requireHolding;
import static com.sems.module.order.rules.OrderRules.requireStatus;
import static com.sems.module.order.rules.OrderRules.setRef;
import static com.sems.module.order.rules.OrderRules.transit;
import static com.sems.module.order.rules.OrderStatus.CANCELLED;
import static com.sems.module.order.rules.OrderStatus.IN_USE;
import static com.sems.module.order.rules.OrderStatus.LOST;
import static com.sems.module.order.rules.OrderStatus.PENDING_USE;
import static com.sems.module.order.rules.OrderStatus.RETURNING;
import static com.sems.module.order.rules.OrderStatus.TYPE_PICKUP;
import static com.sems.module.order.rules.OrderStatus.TYPE_SEND;

/** 订单侧规则：T02、T03、T04、T05、T16（基线 4.3，SDS 3.5）。 */
@Component
public class OrderTransitionRules implements TransitionRuleProvider {

    /** 订单号生成后若仍冲突，最多重试的次数（SDS 5.2.2 步骤 4）。 */
    private static final int ORDER_NO_TRIES = 3;

    /** C-15 快递公司枚举。 */
    private static final Set<String> EXPRESS_COMPANIES = Set.of("SF", "JD", "YTO", "ZTO", "STO", "YUNDA", "EMS", "OTHER");
    /** C-29 取件码：字母数字与逗号，≤ 100 字符。 */
    private static final Pattern PICKUP_CODES = Pattern.compile("[A-Za-z0-9,]{1,100}");
    /** C-29 运单号：8~30 位字母数字。 */
    private static final Pattern TRACKING_NO = Pattern.compile("[A-Za-z0-9]{8,30}");
    /** C-29 收件人手机号：11 位，与 ck_bag_order_phone_mask 的前提一致。 */
    private static final Pattern PHONE = Pattern.compile("1[3-9][0-9]{9}");

    private final OrderRepo repo;
    private final StationMapper stations;
    private final SemsProperties props;

    public OrderTransitionRules(OrderRepo repo, StationMapper stations, SemsProperties props) {
        this.repo = repo;
        this.stations = stations;
        this.props = props;
    }

    @Override
    public List<TransitionRule> rules() {
        return List.of(t02(), t03(), t04(), t05(), t16());
    }

    /** T02 扫码取袋：站点启用（4009）；在持上限与 Redis 预扣由状态机完成。 */
    private TransitionRule t02() {
        return TransitionRule.of("T02").event(BagEvent.BORROW).from(BagStatus.IDLE).to(BagStatus.DELIVERING)
                .roles(Role.USER)
                .guard(ctx -> requireEnabledStation(stations, ctx.bag().stationId()))
                .action(this::borrow)
                .build();
    }

    /** T03 撤回：本人、PENDING_USE；袋回原站货架，库存 +1。 */
    private TransitionRule t03() {
        return TransitionRule.of("T03").event(BagEvent.CANCEL).from(BagStatus.DELIVERING).to(BagStatus.IDLE)
                .roles(Role.USER)
                .guard(ctx -> {
                    BagOrder order = requireHolding(repo, ctx, ctx.payload(OrderRefPayload.class).orderNo(), true);
                    requireStatus(order, PENDING_USE);
                })
                .action(ctx -> {
                    BagOrder order = ctx.attr(ATTR_ORDER, BagOrder.class);
                    transit(repo, order, CANCELLED, w -> w.set(BagOrder::getCancelledAt, ctx.now()));
                    setRef(ctx, order);
                    pushOrder(ctx, order, CANCELLED);
                    ctx.pushes().add(PushMessage.stockChanged(ctx.bag().stationId()));
                })
                .stock(ctx -> List.of(new StockAdjust(ctx.bag().stationId(), 1)))
                .build();
    }

    /** T04 启用登记（自环）：本人、PENDING_USE；按类型校验字段（3001）；SEND 运单号唯一（4007）。 */
    private TransitionRule t04() {
        return TransitionRule.of("T04").event(BagEvent.START_USE).from(BagStatus.DELIVERING).to(BagStatus.DELIVERING)
                .roles(Role.USER)
                .guard(ctx -> {
                    StartUsePayload p = ctx.payload(StartUsePayload.class);
                    BagOrder order = requireHolding(repo, ctx, p.orderNo(), true);
                    requireStatus(order, PENDING_USE);
                    validateStartFields(order.getOrderType(), p);
                })
                .action(this::startUse)
                .build();
    }

    /** T05 申报归还（自环）：本人、IN_USE；归还站存在且启用。 */
    private TransitionRule t05() {
        return TransitionRule.of("T05").event(BagEvent.DECLARE_RETURN).from(BagStatus.DELIVERING)
                .to(BagStatus.DELIVERING)
                .roles(Role.USER)
                .guard(ctx -> {
                    ReturnPayload p = ctx.payload(ReturnPayload.class);
                    BagOrder order = requireHolding(repo, ctx, p.orderNo(), true);
                    requireStatus(order, IN_USE);
                    requireEnabledStation(stations, p.returnStationId());
                })
                .action(ctx -> {
                    ReturnPayload p = ctx.payload(ReturnPayload.class);
                    BagOrder order = ctx.attr(ATTR_ORDER, BagOrder.class);
                    transit(repo, order, RETURNING, w -> w
                            .set(BagOrder::getReturnStationId, p.returnStationId())
                            .set(BagOrder::getReturnDeclaredAt, ctx.now()));
                    setRef(ctx, order);
                    pushOrder(ctx, order, RETURNING);
                    ctx.pushes().add(PushMessage.todoChanged(p.returnStationId()));
                })
                .build();
    }

    /** T16 确认遗失：平台；在持订单；距取袋 ≥ C-04（4010）；原因必填。 */
    private TransitionRule t16() {
        return TransitionRule.of("T16").event(BagEvent.CONFIRM_LOST).from(BagStatus.DELIVERING).to(BagStatus.LOST)
                .roles(Role.PLATFORM_ADMIN)
                .guard(ctx -> {
                    LostPayload p = ctx.payload(LostPayload.class);
                    if (!StringUtils.hasText(p.reason())) {
                        throw new BizException(ErrorCode.PARAM_INVALID, "遗失原因必填");
                    }
                    BagOrder order = requireHolding(repo, ctx, p.orderNo(), false);
                    if (order.getBorrowedAt().plusDays(props.getOrder().getLostDays()).isAfter(ctx.now())) {
                        throw new BizException(ErrorCode.LOST_TIME_NOT_REACHED);
                    }
                })
                .action(ctx -> {
                    LostPayload p = ctx.payload(LostPayload.class);
                    BagOrder order = ctx.attr(ATTR_ORDER, BagOrder.class);
                    transit(repo, order, LOST, w -> w
                            .set(BagOrder::getLostReason, p.reason())
                            .set(BagOrder::getLostAt, ctx.now()));
                    setRef(ctx, order);
                    pushOrder(ctx, order, LOST);
                })
                .build();
    }

    /** T02 动作：插入 PENDING_USE 订单（SDS 3.5），订单号先查后用，最多 3 次。 */
    private void borrow(TransitionContext ctx) {
        BorrowPayload p = ctx.payload(BorrowPayload.class);
        BagSnapshot bag = ctx.bag();
        BagOrder order = new BagOrder();
        order.setOrderNo(nextOrderNo(ctx.now()));
        order.setClientRequestId(p.clientRequestId());
        order.setOrderType(p.orderType());
        order.setUserId(ctx.operator().userId());
        order.setBagId(bag.id());
        order.setBagCode(bag.bagCode());
        order.setBorrowStationId(bag.stationId());
        order.setStatus(PENDING_USE);
        order.setOverdueFlag(false);
        order.setBorrowedAt(ctx.now());
        order.setVersion(0);
        repo.insert(order);
        setRef(ctx, order);
        ctx.putAttr(ATTR_ORDER_NO, order.getOrderNo());
        pushOrder(ctx, order, PENDING_USE);
        ctx.pushes().add(PushMessage.stockChanged(bag.stationId()));
    }

    private void startUse(TransitionContext ctx) {
        StartUsePayload p = ctx.payload(StartUsePayload.class);
        BagOrder order = ctx.attr(ATTR_ORDER, BagOrder.class);
        boolean pickup = TYPE_PICKUP.equals(order.getOrderType());
        if (!pickup && repo.trackingExists(p.expressCompany(), p.trackingNo())) {
            throw new BizException(ErrorCode.TRACKING_NO_DUPLICATE);
        }
        // 入库前掩码，明文手机号不落库（基线 4.4）
        String phoneMask = pickup ? null : MaskUtils.maskPhone(p.recipientPhone());
        try {
            transit(repo, order, IN_USE, w -> {
                w.set(BagOrder::getStartedAt, ctx.now());
                if (pickup) {
                    w.set(BagOrder::getPickupCodes, StringUtils.hasText(p.pickupCodes()) ? p.pickupCodes() : null)
                            .set(BagOrder::getParcelCount, p.parcelCount());
                } else {
                    w.set(BagOrder::getExpressCompany, p.expressCompany())
                            .set(BagOrder::getTrackingNo, p.trackingNo())
                            .set(BagOrder::getRecipientName, p.recipientName())
                            .set(BagOrder::getRecipientPhoneMask, phoneMask);
                }
            });
        } catch (DuplicateKeyException e) {
            // 先查后写之间的并发插入，以 UK(express_company, tracking_no) 为准
            throw new BizException(ErrorCode.TRACKING_NO_DUPLICATE);
        }
        setRef(ctx, order);
        pushOrder(ctx, order, IN_USE);
    }

    /** 基线 4.4 / C-29 的必填与格式校验，失败 3001。 */
    static void validateStartFields(String orderType, StartUsePayload p) {
        if (TYPE_PICKUP.equals(orderType)) {
            if (StringUtils.hasText(p.pickupCodes()) && !PICKUP_CODES.matcher(p.pickupCodes()).matches()) {
                throw new BizException(ErrorCode.PARAM_INVALID, "取件码格式不正确");
            }
            if (p.parcelCount() == null || p.parcelCount() < 1 || p.parcelCount() > 10) {
                throw new BizException(ErrorCode.PARAM_INVALID, "包裹件数须为 1~10");
            }
            return;
        }
        if (!TYPE_SEND.equals(orderType)) {
            throw new BizException(ErrorCode.PARAM_INVALID, "订单类型不合法");
        }
        if (p.expressCompany() == null || !EXPRESS_COMPANIES.contains(p.expressCompany())) {
            throw new BizException(ErrorCode.PARAM_INVALID, "快递公司不合法");
        }
        if (p.trackingNo() == null || !TRACKING_NO.matcher(p.trackingNo()).matches()) {
            throw new BizException(ErrorCode.PARAM_INVALID, "运单号须为 8~30 位字母数字");
        }
        if (!StringUtils.hasText(p.recipientName()) || p.recipientName().codePointCount(0, p.recipientName().length()) > 20) {
            throw new BizException(ErrorCode.PARAM_INVALID, "收件人姓名须为 1~20 字符");
        }
        if (p.recipientPhone() == null || !PHONE.matcher(p.recipientPhone()).matches()) {
            throw new BizException(ErrorCode.PARAM_INVALID, "收件人手机号格式不正确");
        }
    }

    private String nextOrderNo(LocalDateTime now) {
        for (int i = 0; i < ORDER_NO_TRIES; i++) {
            String orderNo = NoGenerator.orderNo(now);
            if (!repo.orderNoExists(orderNo)) {
                return orderNo;
            }
        }
        throw new BizException(ErrorCode.INTERNAL_ERROR);
    }
}
