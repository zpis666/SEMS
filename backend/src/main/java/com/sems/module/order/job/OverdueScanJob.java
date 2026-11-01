package com.sems.module.order.job;

import com.sems.config.SemsProperties;
import com.sems.module.order.repo.OrderRepo;
import com.sems.push.PushMessage;
import com.sems.push.PushService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;

/** C-03 逾期标记（SDS 7.5.1）：只置 overdue_flag，不改订单状态。阈值由 Clock 计算，不用数据库 NOW()。 */
@Slf4j
@Component
public class OverdueScanJob {

    private final OrderRepo repo;
    private final PushService pushService;
    private final SemsProperties props;
    private final Clock clock;

    public OverdueScanJob(OrderRepo repo, PushService pushService, SemsProperties props, Clock clock) {
        this.repo = repo;
        this.pushService = pushService;
        this.props = props;
        this.clock = clock;
    }

    @Scheduled(cron = "${sems.job.overdue-cron}")
    public void scan() {
        LocalDateTime threshold = LocalDateTime.now(clock).minusDays(props.getOrder().getOverdueDays());
        int marked = repo.markOverdue(threshold);
        if (marked > 0) {
            log.info("逾期标记 {} 单", marked);
            pushService.publish(List.of(PushMessage.dashboardChanged()));
        }
    }
}
