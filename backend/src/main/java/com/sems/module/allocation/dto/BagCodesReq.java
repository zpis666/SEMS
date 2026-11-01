package com.sems.module.allocation.dto;

import java.util.List;

/** 调拨核收（A48）与在途遗失（A50）的袋码清单。 */
public record BagCodesReq(List<String> bagCodes) {
}
