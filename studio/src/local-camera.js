const preview = document.getElementById('local-camera-preview');
const toggle = document.getElementById('local-camera-toggle');
const status = document.getElementById('local-camera-status');
let currentRequest;

function stopCamera(message = 'Camera off', error = false) {
  currentRequest = undefined;
  preview.srcObject?.getTracks().forEach(track => track.stop());
  preview.srcObject = null;
  preview.hidden = true;
  toggle.textContent = 'Turn on camera';
  status.textContent = message;
  status.dataset.error = String(error);
}

const cameraErrors = {
  NotAllowedError: 'Camera access was denied. Check Camera access and Let desktop apps access your camera in Windows Settings.',
  NotFoundError: 'No webcam was found. Connect or enable your webcam and try again.',
  NotReadableError: 'Could not open the webcam. Close other apps using it and try again.',
};

toggle.addEventListener('click', async () => {
  if (currentRequest) {
    stopCamera();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    stopCamera('Webcam access is unavailable. Open the PresenceLink Studio desktop app.', true);
    return;
  }

  const request = {};
  currentRequest = request;
  toggle.textContent = 'Turn off camera';
  status.textContent = 'Opening camera…';
  status.dataset.error = 'false';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    if (currentRequest !== request) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (currentRequest === request) stopCamera('The webcam disconnected. Turn it on to try again.', true);
    }, { once: true });
    preview.srcObject = stream;
    await preview.play();
    if (currentRequest !== request) return;
    preview.hidden = false;
    status.textContent = 'Local preview only';
  } catch (error) {
    if (currentRequest === request) {
      stopCamera(cameraErrors[error.name] ?? 'Could not start the webcam. Try again.', true);
    }
  }
});

window.addEventListener('pagehide', () => stopCamera());
