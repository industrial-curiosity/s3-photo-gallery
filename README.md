# S3 Photo Gallery

Browse, back up and manage private photo libraries from a browser or installed PWA. Each library uses its own AWS API, S3 media and DynamoDB v2 catalog. Connect multiple libraries on one device without registering a gallery account.

**We recommend hosting the entire gallery yourself.** You can also deploy only the API and opt in to the website at photos.industrialcuriosity.com. Whoever publishes that website can change the code that handles your credentials and private photos.

## Getting started

Use Node.js 24 and npm. From the repository root, build and test the gallery with synthetic data. These commands do not deploy anything.

```sh
npm ci
npm run build
npm test
npm run test:stacks
```

Follow the [operator guide](docs/operations.md) to prepare a v2 library, generate a connector key and configure hosting. For a new library without photo-copy or to enable uploads on an existing API, see [Phone backup](docs/operations.md#phone-backup). Start with an isolated test library. The [one-off AWS rehearsal](docs/gallery-rehearsal.md) covered one synthetic original. Large migrations and conversion remain unverified. Media without prepared thumbnails shows a placeholder.

## Connect a photo-copy library to an existing website

In photo-copy, connect your v2 catalog and open **Storage setup → s3-photo-gallery API settings**. Check the allowed website origin and copy **Full API configuration (JSON)**. The interface supplies all library settings, including `catalogId` and `generation`. You don't need to look up DynamoDB records.

With your AWS profile active and `AWS_ACCOUNT_NO` set in `.env`, run these commands from the repository root.

```sh
npm run discover:api-config
npm run deploy:api -- gallery.local.json
```

The first command prompts for a stack name, the region shown in photo-copy and the copied JSON. It creates `gallery.local.json` and a private `connector-*.key`. The second deploys your API and checks media bucket CORS. Review the proposed rule and enter `y` to apply it if prompted. The default leaves the bucket unchanged. Already deployed? Run `npm run connect:api` from the repository root to see your endpoint and matching key file again. On macOS, paste the endpoint first, then answer `y` to copy the key. Follow the [connection guide](docs/operations.md#connect-and-test) to enter the stack's `Endpoint` and the key file contents in the gallery.

## Publish photos.industrialcuriosity.com

The checked-in [prod-us configuration](lib/stacks.json) publishes the static PWA only. With AWS_ACCOUNT_NO set in .env, the matching AWS profile active and GALLERY_CONFIG unset, run the following from the repository root.

```sh
npm run deploy:website
```

This builds the PWA and deploys its certificate and website stacks. It uses the existing public industrialcuriosity.com Route 53 zone. It leaves the root domain and private libraries alone. For your own domain or a private library, follow the [deployment guide](docs/operations.md#configure-stacks) first.

## Development

- [Architecture and manager behavior](docs/gallery-design.md)
- [Shared catalog contract](docs/gallery-v2.md)
- [Browser checks and benchmarks](docs/local-verification.md)
- [Deployment and rollback](docs/operations.md)

## License

[MIT](LICENSE)
