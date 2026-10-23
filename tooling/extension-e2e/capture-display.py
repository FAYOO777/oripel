"""Capture this test's Xvfb display, including native permission popup windows.

Firefox's drawSnapshot captures browser content but omits separate popup widgets.
Uses existing libX11 and Python's standard library; no desktop/image dependency.
The runner fixes Xvfb to a 24-bit screen with 32-bit little-endian pixel storage.
"""

import ctypes as c
import ctypes.util
import struct
import sys
import zlib
from pathlib import Path


class XImage(c.Structure):
    _fields_ = [
        ("width", c.c_int), ("height", c.c_int), ("xoffset", c.c_int),
        ("format", c.c_int), ("data", c.c_void_p), ("byte_order", c.c_int),
        ("bitmap_unit", c.c_int), ("bitmap_bit_order", c.c_int),
        ("bitmap_pad", c.c_int), ("depth", c.c_int),
        ("bytes_per_line", c.c_int), ("bits_per_pixel", c.c_int),
        ("red_mask", c.c_ulong), ("green_mask", c.c_ulong),
        ("blue_mask", c.c_ulong),
    ]


def capture(destination):
    x11 = c.CDLL(ctypes.util.find_library("X11"))
    x11.XOpenDisplay.argtypes = [c.c_char_p]
    x11.XOpenDisplay.restype = c.c_void_p
    x11.XDefaultRootWindow.argtypes = [c.c_void_p]
    x11.XDefaultRootWindow.restype = c.c_ulong
    for name in ("XDisplayWidth", "XDisplayHeight"):
        function = getattr(x11, name)
        function.argtypes = [c.c_void_p, c.c_int]
        function.restype = c.c_int
    x11.XGetImage.argtypes = [
        c.c_void_p, c.c_ulong, c.c_int, c.c_int, c.c_uint, c.c_uint,
        c.c_ulong, c.c_int,
    ]
    x11.XGetImage.restype = c.POINTER(XImage)
    x11.XDestroyImage.argtypes = [c.POINTER(XImage)]
    x11.XCloseDisplay.argtypes = [c.c_void_p]
    display = x11.XOpenDisplay(None)
    if not display:
        raise RuntimeError("Cannot open the isolated Xvfb display")
    image = None
    try:
        width = x11.XDisplayWidth(display, 0)
        height = x11.XDisplayHeight(display, 0)
        image = x11.XGetImage(
            display, x11.XDefaultRootWindow(display), 0, 0, width, height,
            c.c_ulong(-1).value, 2,
        )
        if not image:
            raise RuntimeError("XGetImage failed")
        info = image.contents
        if (info.bits_per_pixel, info.byte_order, info.red_mask,
                info.green_mask, info.blue_mask) != (
                32, 0, 0xFF0000, 0xFF00, 0xFF):
            raise RuntimeError("Unexpected Xvfb pixel format")
        raw = c.string_at(info.data, info.bytes_per_line * height)
        rows = []
        for y in range(height):
            line = raw[y * info.bytes_per_line: y * info.bytes_per_line + width * 4]
            rgb = bytearray(width * 3)
            rgb[0::3], rgb[1::3], rgb[2::3] = line[2::4], line[1::4], line[0::4]
            rows.append(b"\x00" + rgb)

        def chunk(kind, data):
            return (struct.pack("!I", len(data)) + kind + data
                    + struct.pack("!I", zlib.crc32(kind + data)))

        png = (b"\x89PNG\r\n\x1a\n"
               + chunk(b"IHDR", struct.pack("!2I5B", width, height, 8, 2, 0, 0, 0))
               + chunk(b"IDAT", zlib.compress(b"".join(rows)))
               + chunk(b"IEND", b""))
        Path(destination).write_bytes(png)
    finally:
        if image:
            x11.XDestroyImage(image)
        x11.XCloseDisplay(display)


if __name__ == "__main__":
    capture(sys.argv[1])
