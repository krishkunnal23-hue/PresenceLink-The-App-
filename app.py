import argparse
import atexit
import socket
import threading
import time
import cv2
from flask import Flask, Response, jsonify, render_template

app = Flask(__name__)


class CameraStream:
    def __init__(self, index=0, width=1280, height=720, fps=30, quality=80):
        self.index = index
        self.width = width
        self.height = height
        self.fps = fps
        self.quality = quality

        self.cap = cv2.VideoCapture(self.index, cv2.CAP_V4L2)
        if not self.cap.isOpened():
            raise RuntimeError(
                f"Could not open camera index {self.index}. "
                "Run 'v4l2-ctl --list-devices' to find the correct index."
            )

        # Force MJPG so USB/integrated webcams don't bottleneck on raw YUYV
        self.cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.width)
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.height)
        self.cap.set(cv2.CAP_PROP_FPS, self.fps)

        self.actual_width = int(self.cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        self.actual_height = int(self.cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

        self.jpeg = None
        self.running = True
        self.condition = threading.Condition()
        self.thread = threading.Thread(target=self._capture_loop, daemon=True)
        self.thread.start()

    def _capture_loop(self):
        encode_params = [int(cv2.IMWRITE_JPEG_QUALITY), self.quality]
        while self.running:
            ok, frame = self.cap.read()
            if not ok:
                time.sleep(0.05)
                continue

            ok, buffer = cv2.imencode(".jpg", frame, encode_params)
            if ok:
                with self.condition:
                    self.jpeg = buffer.tobytes()
                    self.condition.notify_all()

    def get_frame(self):
        with self.condition:
            self.condition.wait(timeout=2.0)
            return self.jpeg

    def stop(self):
        self.running = False
        if self.thread.is_alive():
            self.thread.join(timeout=1.0)
        if self.cap.isOpened():
            self.cap.release()


camera = None


def get_lan_ip():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


def generate_mjpeg():
    while True:
        frame = camera.get_frame()
        if frame is None:
            continue
        yield (
            b"--frame\r\n"
            b"Content-Type: image/jpeg\r\n\r\n" + frame + b"\r\n"
        )


@app.route("/")
def index():
    return render_template(
        "index.html",
        width=camera.actual_width,
        height=camera.actual_height,
    )


@app.route("/video_feed")
def video_feed():
    return Response(
        generate_mjpeg(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
    )


@app.route("/snapshot")
def snapshot():
    frame = camera.get_frame()
    if frame is None:
        return "No frame available", 503
    return Response(
        frame,
        mimetype="image/jpeg",
        headers={"Content-Disposition": "attachment; filename=snapshot.jpg"},
    )


@app.route("/status")
def status():
    return jsonify(
        {
            "active": camera.running,
            "resolution": f"{camera.actual_width}x{camera.actual_height}",
        }
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Linux Webcam LAN Streamer")
    parser.add_argument("--camera", type=int, default=0, help="Camera index (default: 0)")
    parser.add_argument("--port", type=int, default=5000, help="Port to listen on (default: 5000)")
    parser.add_argument("--width", type=int, default=1280, help="Frame width (default: 1280)")
    parser.add_argument("--height", type=int, default=720, help="Frame height (default: 720)")
    parser.add_argument("--quality", type=int, default=80, help="JPEG quality 1-100 (default: 80)")
    args = parser.parse_args()

    camera = CameraStream(
        index=args.camera,
        width=args.width,
        height=args.height,
        quality=args.quality,
    )
    atexit.register(camera.stop)

    lan_ip = get_lan_ip()
    print(f"\nStreaming camera /dev/video{args.camera} ({camera.actual_width}x{camera.actual_height})")
    print(f"Local URL:   http://127.0.0.1:{args.port}")
    print(f"Windows URL: http://{lan_ip}:{args.port}\n")

    app.run(host="0.0.0.0", port=args.port, threaded=True, use_reloader=False)