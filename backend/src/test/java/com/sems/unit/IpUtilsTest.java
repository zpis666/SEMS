package com.sems.unit;

import com.sems.common.IpUtils;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

class IpUtilsTest {

    @Test
    void trustsRealIpFromLoopbackProxy() {
        var request = request("127.0.0.1");
        request.addHeader("X-Real-IP", "10.0.0.8");

        assertThat(IpUtils.clientIp(request)).isEqualTo("10.0.0.8");
    }

    @Test
    void ignoresRealIpFromUntrustedPeer() {
        var request = request("10.0.0.5");
        request.addHeader("X-Real-IP", "10.0.0.8");

        assertThat(IpUtils.clientIp(request)).isEqualTo("10.0.0.5");
    }

    @Test
    void neverReadsForwardedFor() {
        var request = request("127.0.0.1");
        request.addHeader("X-Forwarded-For", "1.2.3.4");

        assertThat(IpUtils.clientIp(request)).isEqualTo("127.0.0.1");
    }

    @Test
    void forwardedForDoesNotOverrideRealIp() {
        var request = request("127.0.0.1");
        request.addHeader("X-Forwarded-For", "1.2.3.4");
        request.addHeader("X-Real-IP", "10.0.0.8");

        assertThat(IpUtils.clientIp(request)).isEqualTo("10.0.0.8");
    }

    @Test
    void fallsBackWhenRealIpIsInvalid() {
        var request = request("127.0.0.1");
        request.addHeader("X-Real-IP", "not-an-ip");

        assertThat(IpUtils.clientIp(request)).isEqualTo("127.0.0.1");
    }

    @Test
    void acceptsIpv6RealIpFromIpv6Loopback() {
        var request = request("0:0:0:0:0:0:0:1");
        request.addHeader("X-Real-IP", "2001:db8::1");

        assertThat(IpUtils.clientIp(request)).isEqualTo("2001:db8::1");
    }

    private static MockHttpServletRequest request(String remoteAddr) {
        var request = new MockHttpServletRequest();
        request.setRemoteAddr(remoteAddr);
        return request;
    }
}
