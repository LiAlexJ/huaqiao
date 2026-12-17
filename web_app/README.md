# Real-Time Translator web app

The React frontend for the translator.

## Run it

Needs Node 22.22 or later and Rust. `../run_local.sh` installs packages when needed, then starts the app with storage, the session API (`../session_function`) and the proxy (`../proxy`).

```sh
../run_local.sh   # http://localhost:5173, Ctrl+C stops everything
npm run build     # checks the code, then builds dist/
```

## Deploy

Live at https://lemon-stone-0a5667510.5.azurestaticapps.net (Azure Static Web Apps, Free plan, $0), with the session API and a storage account for sessions (pennies a month).
Needs the Azure CLI, signed in (`az login`) with access to the class subscription, and `npm install` done in `../session_function`.

```sh
infra/deploy.sh sdcc-translator-web
```
