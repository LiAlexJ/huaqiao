# Real-Time Translation App

Two people talk face to face, each in their own language, and hear each other translated. English, Chinese, German and Hindi.

## Use it

Open https://lemon-stone-0a5667510.5.azurestaticapps.net on two phones.

1. On the first phone, enter your name and language, then tap **Conversation**.
2. On the second phone, scan the QR code (or open the shared link), enter a name and language, and tap **Join and start talking**.
3. On both phones, run **Check mic** and the sound test, then start.
4. Hold the mic button while you talk and let go when you're done. The other phone plays the translation.

## Run it locally

Needs Node 22.22 or later and Rust.

```sh
./run_local.sh   # http://localhost:5173, Ctrl+C stops everything
```

This starts the web app, the session API with local storage, and the proxy, which uses the deployed translation service. To try a conversation on one computer, open http://localhost:5173 in a normal window and the invite link in a private window. Phones can't join a local run, because their browsers only allow the microphone on https.

To run the translation service locally too, it needs Docker and an Azure Speech key. Put `AZ_SPEECH_SUBSCRIPTION` and `AZ_SPEECH_REGION` in `translation_service/.env`, then:

```sh
(cd translation_service && docker compose up)
BACKEND_URL=ws://127.0.0.1:8000 ./run_local.sh
```

## Parts

- `web_app/`: the React app and its deploy script
- `session_function/`: the session API that creates and joins conversations
- `proxy/`: connects each phone to the translation service
- `translation_service/`: speech translation with Azure Speech
