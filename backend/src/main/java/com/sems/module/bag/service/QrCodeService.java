package com.sems.module.bag.service;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** 袋二维码（SDS 7.4.3）：PNG 300×340，上方二维码、下方袋码文本。 */
@Service
public class QrCodeService {

    static final int QR_SIZE = 300;
    static final int LABEL_HEIGHT = 40;
    static final int WIDTH = QR_SIZE;
    static final int HEIGHT = QR_SIZE + LABEL_HEIGHT;

    private final SemsProperties props;

    public QrCodeService(SemsProperties props) {
        this.props = props;
    }

    /** 单袋 PNG。 */
    public byte[] png(String bagCode) {
        try {
            BitMatrix matrix = new QRCodeWriter().encode(content(bagCode), BarcodeFormat.QR_CODE, QR_SIZE, QR_SIZE,
                    Map.of(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M,
                            EncodeHintType.CHARACTER_SET, "UTF-8",
                            EncodeHintType.MARGIN, 2));
            BufferedImage canvas = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = canvas.createGraphics();
            try {
                g.setColor(Color.WHITE);
                g.fillRect(0, 0, WIDTH, HEIGHT);
                g.drawImage(MatrixToImageWriter.toBufferedImage(matrix), 0, 0, QR_SIZE, QR_SIZE, null);
                g.setColor(Color.BLACK);
                g.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 20));
                FontMetrics fm = g.getFontMetrics();
                int x = (WIDTH - fm.stringWidth(bagCode)) / 2;
                int y = QR_SIZE + (LABEL_HEIGHT + fm.getAscent() - fm.getDescent()) / 2;
                g.drawString(bagCode, x, y);
            } finally {
                g.dispose();
            }
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            ImageIO.write(canvas, "png", bytes);
            return bytes.toByteArray();
        } catch (com.google.zxing.WriterException | IOException e) {
            throw new BizException(ErrorCode.INTERNAL_ERROR, "二维码生成失败");
        }
    }

    /** 批量 ZIP 直接写入响应流，条目名 {bagCode}.png，不落盘。 */
    public void zip(List<String> bagCodes, OutputStream out) throws IOException {
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            for (String bagCode : bagCodes) {
                zip.putNextEntry(new ZipEntry(bagCode + ".png"));
                zip.write(png(bagCode));
                zip.closeEntry();
            }
        }
    }

    /** 二维码内容为明文 URL（SDS 7.4.3），域名取 C-23。 */
    String content(String bagCode) {
        String base = props.getQrcode().getBaseUrl();
        if (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        return base + "/m/bag/" + bagCode;
    }
}
