# PresenceLink Studio

A Windows x64 desktop coding workspace with a dark theme, JavaScript editor and a demo invigilator view. The camera panel can display the LAN stream from [PresenceLink-The-App- on the master branch](https://github.com/krishkunnal23-hue/PresenceLink-The-App-/tree/master). The upstream streamer runs on Linux and the viewer runs on Windows.

## Open the Windows build

1. Extract the entire Windows ZIP into a folder.
2. Open `PresenceLink-Studio.exe` in that folder. Keep the executable and its support files together.
3. Click **Run code** or press **Ctrl+Enter** to try the JavaScript editor. **Save file** downloads `solution.js`. Your current draft also stays in the desktop app between launches.
4. Under **My camera**, click **Turn on camera** to preview the Windows webcam. You can keep watching the second-device feed while the preview is open. The Windows preview stays on your PC, and **Turn off camera** releases the webcam.

The Windows build is unsigned, so Windows may display a SmartScreen prompt. It is a portable x64 build for Windows 10 or 11.

## Connect the second device

1. On the Linux device with the camera, start PresenceLink’s streamer. For a fresh checkout:

   ```bash
   git clone --branch master https://github.com/krishkunnal23-hue/PresenceLink-The-App-.git
   cd PresenceLink-The-App-
   python3 -m venv venv
   venv/bin/pip install -r requirements.txt
   venv/bin/python app.py
   ```

2. Put the Windows PC and camera device on the same trusted network.
3. Copy the **Windows URL** printed by the streamer into **Second-device address**, then select **Connect camera**. Studio adds `/video_feed` when you enter the base URL. A complete stream URL also works.
4. The panel shows **Live** after it decodes a video frame. **Back to demo** closes the live connection and restores the sample still. The demo uses a generated image.

If the feed is unreachable, confirm the address and port using the URL in a browser and check whether the Linux firewall or the network is blocking access. The streamer serves an unauthenticated HTTP endpoint, so use it on a trusted LAN and keep its port off the public internet. Studio displays the feed without recording it or requesting a microphone. This prototype provides a local viewer. It has no separate remote invigilator login.

## Build from source

Install Node.js 24 and run these commands from the repository:

```powershell
npm ci
npm test
npm start
```

Use `npm run package:windows` to build the Windows x64 app in `release/PresenceLink-Studio-win32-x64/`. The included GitHub Actions workflow runs the camera tests on Windows and uploads a portable build when the repository is pushed to GitHub.

This repository includes the Windows viewer and editor. The Linux camera server remains in the upstream repository.
