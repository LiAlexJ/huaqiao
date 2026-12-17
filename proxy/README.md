# Translation proxy

Connects each phone's WebSocket to a translation backend. Needs Rust.

```sh
cargo run -- --backend-url azure=wss://translation-service.redflower-8ff61833.centralus.azurecontainerapps.io   # ws://127.0.0.1:8080/connect
```

## Deploy

One VM in Central US. Needs the Azure CLI, signed in (`az login`).

```sh
infra/deploy.sh sdcc-translator-proxy   # creates or updates the VM, installs the proxy
infra/logs.sh sdcc-translator-proxy     # the proxy's last 100 log lines
az vm deallocate -g sdcc-translator-proxy -n sdcc-translator-proxy   # stops VM billing; it also stops itself at 2 AM Pacific
az vm start -g sdcc-translator-proxy -n sdcc-translator-proxy        # the proxy starts with it
```
