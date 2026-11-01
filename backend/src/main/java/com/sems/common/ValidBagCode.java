package com.sems.common;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** 袋码格式 + 校验位（基线 10.1），查库前校验，失败 3001。可用于字段、参数与 List 元素（List<@ValidBagCode String>）。 */
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.TYPE_USE})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = ValidBagCode.Validator.class)
public @interface ValidBagCode {

    String message() default "袋码格式或校验位不正确";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<ValidBagCode, String> {
        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            return value == null || BagCodeUtils.isValid(value);   // 非空由 @NotBlank 负责
        }
    }
}
