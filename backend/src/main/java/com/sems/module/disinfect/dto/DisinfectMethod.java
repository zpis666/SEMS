package com.sems.module.disinfect.dto;

/** 消毒方法（基线 C-16）。 */
public enum DisinfectMethod {

    UV("紫外线"),
    SPRAY("消毒液喷洒"),
    HEAT("高温");

    private final String label;

    DisinfectMethod(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }
}
