package com.sems.unit;

import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.sems.module.bag.mapper.BagMapper;
import com.sems.statemachine.BagTransferLogMapper;
import com.sems.statemachine.StateMachineMapper;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.core.importer.Location;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/**
 * 分层与状态机唯一入口的架构约束（SDS 3.4、基线 2 节约定）。
 * 只分析生产代码，测试类不参与。
 */
@AnalyzeClasses(packages = "com.sems", importOptions = ArchitectureTest.MainClassesOnly.class)
class ArchitectureTest {

    /** 只导入 target 下的生产类：ImportOption.DoNotIncludeTests 依赖固定目录名，自定义目录（target-p4a）下会漏判。 */
    public static final class MainClassesOnly implements ImportOption {
        @Override
        public boolean includes(Location location) {
            return !location.contains("test-classes");
        }
    }

    private static final String STATEMACHINE = "com.sems.statemachine..";

    /** statemachine 不依赖业务模块，转移规则由模块反向注册。 */
    @ArchTest
    static final ArchRule statemachineMustNotDependOnModules = noClasses()
            .that().resideInAPackage(STATEMACHINE)
            .should().dependOnClassesThat().resideInAPackage("com.sems.module..");

    /** Controller 不直连 Mapper，经 Service 访问数据。 */
    @ArchTest
    static final ArchRule controllersMustNotAccessMappers = noClasses()
            .that().resideInAPackage("..controller..")
            .should().dependOnClassesThat().resideInAPackage("..mapper..");

    /** 袋状态表只能由状态机经 CAS 条件更新修改，其他包不得直接持有 StateMachineMapper。 */
    @ArchTest
    static final ArchRule onlyStateMachineUsesStateMachineMapper = noClasses()
            .that().resideOutsideOfPackage(STATEMACHINE)
            .should().dependOnClassesThat().areAssignableTo(StateMachineMapper.class);

    /** 流转日志只能由状态机写入（查询仍允许）。 */
    @ArchTest
    static final ArchRule onlyStateMachineInsertsTransferLog = noClasses()
            .that().resideOutsideOfPackage(STATEMACHINE)
            .should().callMethod(BagTransferLogMapper.class, "insert", Object.class);

    /** 任何模块不得直接写 bag 表，袋状态与 station_id 只经状态机变更。 */
    @ArchTest
    static final ArchRule onlyStateMachineWritesBagTable = noClasses()
            .that().resideOutsideOfPackage(STATEMACHINE)
            .should().callMethod(BagMapper.class, "insert", Object.class)
            .orShould().callMethod(BagMapper.class, "updateById", Object.class)
            .orShould().callMethod(BagMapper.class, "update", Object.class, Wrapper.class);
}
