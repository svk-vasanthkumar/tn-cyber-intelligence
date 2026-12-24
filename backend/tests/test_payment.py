import unittest

from app.agents.payment import Payment, analyze_payment, checksum


class PaymentTests(unittest.TestCase):
    def test_uri(self):
        p = analyze_payment(
            Payment(text="Demo@ybl upi://pay?pa=demo%40ybl fake@other bad@example.com")
        )
        self.assertEqual(p.occurrences, {"demo@ybl": 2, "fake@other": 1})
        self.assertIsNone(p.account_verified)
        self.assertEqual(p.identifiers["fake@other"], "unknown")

    def test_checksum(self):
        self.assertEqual(checksum("1111111111111111111114oLvT2"), "valid Base58Check")
        self.assertEqual(checksum("1111111111111111111114oLvT3"), "invalid Base58Check")

    def test_synthetic_qr(self):
        import base64
        import io

        import zxingcpp
        from PIL import Image

        code = zxingcpp.create_barcode("demo@ybl", zxingcpp.BarcodeFormat.QRCode)
        img = zxingcpp.write_barcode_to_image(code, scale=4)
        buf = io.BytesIO()
        Image.fromarray(__import__("numpy").asarray(img)).save(buf, format="PNG")
        self.assertIn(
            "demo@ybl",
            analyze_payment(
                Payment(qr_png=base64.b64encode(buf.getvalue()).decode())
            ).identifiers,
        )
