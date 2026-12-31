# Real-Time Translation App

Two people talk face to face, each in their own language, and hear each other translated. English and Chinese.

## Use it

Open https://d3j9dgokufnj9w.cloudfront.net on two phones.

1. On the first phone, enter your name to get a QR code. If you speak Chinese, tap **中文**.
2. On the second phone, scan the code with the camera (or open the shared link) and enter a name. It opens in the other language.
3. On both phones, play the test sound, then say something so the app can hear your mic.
4. Hold the mic button while you talk and let go when you're done. The other phone plays the translation as you speak.

## Run it locally

Needs Node 22.22 or later.

```sh
./run_local.sh   # http://localhost:5173, Ctrl+C stops everything
```

This starts the web app and the session API with local storage. Conversations go through the live translation server, so it has to be on. To try a conversation on one computer, open http://localhost:5173 in a normal window and the invite link in a private window. Phones can't join a local run, because their browsers only allow the microphone on https.

To run the proxy locally too, which needs Rust, give it the address of a SimulInfer server:

```sh
ENGINE=127.0.0.1:8090 ./run_local.sh
```

Until that engine has a GPU to run on, Google's Gemini can stand in. Put `GEMINI_API_KEY=...` in `gemini_backend/.env`, then:

```sh
GEMINI=1 ./run_local.sh
```

## Deploy

Everything runs on AWS in `us-east-2`. Needs Node, Rust, the AWS CLI, signed in (`aws login`), and `npm install` done in `web_app` and `session_function`.

```sh
infra/deploy.sh   # the site, the session API and the server's files
```

The site and session API stay within the always-free tier. The translation server has its own switch. It costs about $2.24 an hour while it's on, or about 2 cents with Gemini, plus what Google charges:

```sh
infra/server.sh create gemini       # first time only: makes the server
infra/server.sh create hy-simulmt   # or this one, which needs a GPU
infra/server.sh on       # tells you when it's ready
infra/server.sh off      # it also turns itself off after 30 minutes without talking
infra/server.sh delete   # removes the server and its disk
```

The server picks up a new proxy the next time it's turned on.

## Parts

- `web_app/`: the React app
- `session_function/`: the session API that creates and joins conversations
- `proxy/`: connects the two phones to the translation engine, Tencent's [Hy-SimulMT](https://github.com/Tencent-Hunyuan/Hy-SimulMT)
- `gemini_backend/`: a stopgap that translates with Gemini
- `infra/`: the AWS setup
