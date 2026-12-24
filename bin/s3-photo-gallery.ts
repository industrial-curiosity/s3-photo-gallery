#!/usr/bin/env node
import "source-map-support/register";
import { App, Tags, CfnOutput } from "aws-cdk-lib";
import { resolve } from "node:path";
import loadSensitiveJson from "./load-sensitive-json";
import { StorageStack } from "../lib/storage-stack";
import { CertificateStack } from "../lib/certificate-stack";
import {
    S3PhotoGalleryStack,
    GalleryOptions,
} from "../lib/s3-photo-gallery-stack";

interface StackConfig extends GalleryOptions {
    storage?: boolean;
    description?: string;
    domainName?: string;
    subdomainNames?: string[];
    isNakedDomainTarget?: boolean;
    corsOrigin?: string;
}

const app = new App();
Tags.of(app).add("app", "s3-photo-gallery");
const configs: Record<string, StackConfig> = loadSensitiveJson(
    process.env.GALLERY_CONFIG || resolve(__dirname, "../lib/stacks.json"),
);
for (const [name, config] of Object.entries(configs)) {
    const {
        account,
        region,
        description,
        domainName,
        subdomainNames = [],
        isNakedDomainTarget,
    } = config;
    const options: GalleryOptions = { ...config };
    if (config.storage === true) {
        if (!config.api) throw Error("Storage requires an API binding");
        const storageName = "S3PhotoGalleryStorage-" + name;
        const storage = new StorageStack(
            app,
            storageName,
            { env: { account, region } },
            config.api,
        );
        Tags.of(storage).add("stack-name", storageName);
        // The local setup tool records generated names after initializing CONTROL.
        if (!config.api.bucket && !config.api.table) continue;
    }
    if (domainName) {
        if (config.site) throw Error("Choose domainName or site for " + name);
        const domains = subdomainNames.map((sub) => sub + "." + domainName);
        if (isNakedDomainTarget) domains.push(domainName);
        if (!domains.length || new Set(domains).size !== domains.length)
            throw Error("Configure distinct website names for " + name);
        const certName = "S3PhotoGalleryStack-Cert-" + name;
        const cert = new CertificateStack(
            app,
            certName,
            {
                env: { region: "us-east-1", account },
                crossRegionReferences: region !== "us-east-1",
            },
            { domainName, domains },
        );
        Tags.of(cert).add("stack-name", certName);
        options.site = {
            managed: {
                domains,
                certificate: cert.certificate,
                zone: cert.zone,
            },
        };
    }
    const stackName = "S3PhotoGalleryStack-" + name;
    const stack = new S3PhotoGalleryStack(
        app,
        stackName,
        {
            env: { account, region },
            description,
            crossRegionReferences: Boolean(
                domainName && region !== "us-east-1",
            ),
        },
        options,
    );
    if (config.storage === true && config.api)
        new CfnOutput(stack, "CatalogId", { value: config.api.catalogId });
    Tags.of(stack).add("stack-name", stackName);
}
