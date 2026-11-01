package com.sems.security;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.util.regex.Pattern;

/** C-18 校验器。null 交给 @NotBlank 等处理，这里放行。 */
public class ValidPasswordValidator implements ConstraintValidator<ValidPassword, String> {

    // 非空白字符（不含空格），长度 8~32，同时含字母与数字
    private static final Pattern RULE = Pattern.compile("^(?=.*[A-Za-z])(?=.*\\d)\\S{8,32}$");

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || RULE.matcher(value).matches();
    }
}
