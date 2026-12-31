# Translation proxy

Connects the two phones in a conversation, lets one person talk at a time, and sends what they say to SimulInfer, the server that runs Tencent's [Hy-SimulMT](https://github.com/Tencent-Hunyuan/Hy-SimulMT). Needs Rust.

```sh
cargo run -- --engine 127.0.0.1:8090   # ws://127.0.0.1:8080/connect
```

`--backend ws://127.0.0.1:7000` uses `../gemini_backend` instead.
