# Real-Time Translator web app

The React frontend for the translator.

## Run it

Needs Node 22.22 or later and Rust. `../run_local.sh` installs packages when needed, then starts the app with storage, the session API (`../session_function`) and the proxy (`../proxy`).

```sh
../run_local.sh   # http://localhost:5173, Ctrl+C stops everything
npm run build     # checks the code, then builds dist/
```

## Deploy

Live at https://d3j9dgokufnj9w.cloudfront.net, on AWS in `us-east-2`: S3 and CloudFront serve the app, and a Lambda function with a DynamoDB table runs the session API. It is sized to stay within the always-free tier.
Needs the AWS CLI, signed in (`aws login`), and `npm install` done here and in `../session_function`.

```sh
infra/deploy.sh
```
