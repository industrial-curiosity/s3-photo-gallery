import { Stack, StackProps, CfnOutput, Duration } from "aws-cdk-lib";
import { Construct } from "constructs";
import { Code, Function, Runtime } from "aws-cdk-lib/aws-lambda";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import {
    HttpApi,
    HttpMethod,
    CorsHttpMethod,
    CfnStage,
} from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import {
    HttpLambdaAuthorizer,
    HttpLambdaResponseType,
} from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { SiteOptions, website } from "./static-website";

export interface Binding {
    uploads?: boolean;
    bucket: string;
    table: string;
    library: string;
    prefix: string;
    catalogId: string;
    generation: string;
    verifiers: Record<string, string>;
    origins?: string[];
}
export interface GalleryOptions {
    account: string;
    region: string;
    site?: SiteOptions;
    api?: Binding;
}
export class S3PhotoGalleryStack extends Stack {
    constructor(
        scope: Construct,
        id: string,
        props: StackProps,
        options: GalleryOptions,
    ) {
        super(scope, id, props);
        if (!options.site && !options.api) throw Error("Select site or api");
        const origin = options.site ? website(this, options.site) : undefined;
        if (options.api) this.connect(options.api, origin);
    }
    private connect(binding: Binding, origin?: string) {
        const {
            bucket,
            table,
            library,
            prefix,
            catalogId,
            generation,
            verifiers,
        } = binding;
        const origins = [
            ...new Set([
                ...(binding.origins ?? []),
                ...(origin ? [origin] : []),
            ]),
        ];
        if (
            !origins.length ||
            binding.origins?.some(
                (o) =>
                    !o.startsWith("https://") ||
                    new URL(o).origin !== o ||
                    o.includes("*"),
            )
        )
            throw Error("Require exact HTTPS origins");
        if (
            ![bucket, table, library, catalogId, generation, prefix].every(
                (v) => typeof v === "string" && v.length,
            ) ||
            (binding.uploads !== undefined &&
                typeof binding.uploads !== "boolean") ||
            !/^[-a-z0-9.]{3,63}$/.test(bucket) ||
            !/^[-a-zA-Z0-9_.]{3,255}$/.test(table) ||
            !/^[-a-zA-Z0-9_.]+$/.test(library) ||
            !prefix
                .split("/")
                .every(
                    (s) =>
                        /^[-a-zA-Z0-9_.]+$/.test(s) && s !== "." && s !== "..",
                ) ||
            !/^\d+$/.test(generation)
        )
            throw Error("Invalid library binding");
        if (
            !Object.keys(verifiers).length ||
            Object.entries(verifiers).some(
                ([k, v]) =>
                    !/^([a-f0-9]{16})$/.test(k) || !/^[a-f0-9]{64}$/.test(v),
            )
        )
            throw Error("Invalid verifier");
        const runtime = Runtime.NODEJS_24_X;
        const auth = new Function(this, "Verify", {
            runtime,
            handler: "index.handler",
            code: Code.fromAsset("handlers/auth"),
            environment: { VERIFIERS: JSON.stringify(verifiers) },
        });
        const service = new Function(this, "Gallery", {
            runtime,
            handler: "index.handler",
            code: Code.fromAsset(".gallery-build/api"),
            memorySize: 512,
            timeout: Duration.seconds(28),
            environment: {
                TABLE: table,
                BUCKET: bucket,
                PREFIX: prefix,
                LIBRARY: library,
                CATALOG_ID: catalogId,
                GENERATION: generation,
                ...(binding.uploads ? { UPLOADS: "true" } : {}),
            },
        });
        const arn = this.formatArn({
            service: "dynamodb",
            resource: "table",
            resourceName: table,
        });
        const pk = "LIBRARY#" + library;
        service.addToRolePolicy(
            new PolicyStatement({
                actions: ["dynamodb:DescribeTable"],
                resources: [arn],
            }),
        );
        const keys = (values: string[]) => ({
            Null: { "dynamodb:LeadingKeys": "false" },
            "ForAllValues:StringLike": { "dynamodb:LeadingKeys": values },
        });
        service.addToRolePolicy(
            new PolicyStatement({
                actions: [
                    "dynamodb:Query",
                    "dynamodb:GetItem",
                    "dynamodb:BatchGetItem",
                    "dynamodb:PutItem",
                    "dynamodb:UpdateItem",
                    "dynamodb:DeleteItem",
                    "dynamodb:ConditionCheckItem",
                ],
                resources: [arn],
                conditions: keys([pk]),
            }),
        );
        service.addToRolePolicy(
            new PolicyStatement({
                actions: ["dynamodb:Query"],
                resources: [arn + "/index/Browse"],
                conditions: keys([
                    pk,
                    ...["ACTIVE", "TRASH"].flatMap((s) => [
                        pk + "#" + s,
                        pk + "#" + s + "#*",
                    ]),
                ]),
            }),
        );
        const bucketArn = "arn:" + this.partition + ":s3:::" + bucket;
        const paths = ["media/", "thumbnails/v1/"].map(
            (path) => prefix + "/" + library + "/" + path,
        );
        service.addToRolePolicy(
            new PolicyStatement({
                actions: ["s3:ListBucketVersions"],
                resources: [bucketArn],
                conditions: {
                    StringLike: { "s3:prefix": paths.map((p) => p + "*") },
                },
            }),
        );
        const mediaKeys = [
            paths[0] + "*",
            ...["320", "1280"].map(
                (width) => paths[1] + "*/" + width + ".webp",
            ),
        ];
        const mediaResources = mediaKeys.map((key) => bucketArn + "/" + key);
        service.addToRolePolicy(
            new PolicyStatement({
                actions: ["s3:DeleteObjectVersion"],
                resources: mediaResources,
            }),
        );
        const settings =
            prefix + "/" + library + "/configuration/thumbnails.json";
        if (binding.uploads) {
            service.addToRolePolicy(
                new PolicyStatement({
                    actions: [
                        "s3:PutObject",
                        "s3:ListMultipartUploadParts",
                        "s3:AbortMultipartUpload",
                        "s3:GetObjectVersion",
                        "s3:GetObjectAttributes",
                    ],
                    resources: mediaResources,
                }),
            );
            service.addToRolePolicy(
                new PolicyStatement({
                    actions: ["s3:GetObject", "s3:PutObject"],
                    resources: [bucketArn + "/" + settings],
                }),
            );
            service.addToRolePolicy(
                new PolicyStatement({
                    actions: ["s3:ListBucket"],
                    resources: [bucketArn],
                    conditions: {
                        StringLike: { "s3:prefix": mediaKeys },
                    },
                }),
            );
        }
        service.addToRolePolicy(
            new PolicyStatement({
                actions: ["s3:ListBucket"],
                resources: [bucketArn],
                conditions: {
                    StringEquals: {
                        "s3:prefix": binding.uploads
                            ? [...paths, settings]
                            : paths,
                    },
                },
            }),
        );
        service.addToRolePolicy(
            new PolicyStatement({
                actions: ["s3:GetObject"],
                resources: paths.map((path) => bucketArn + "/" + path + "*"),
            }),
        );
        const api = new HttpApi(this, "Api", {
            corsPreflight: {
                allowOrigins: origins,
                allowMethods: [
                    CorsHttpMethod.GET,
                    CorsHttpMethod.POST,
                    CorsHttpMethod.PATCH,
                ],
                allowHeaders: ["Authorization", "Content-Type", "If-Match"],
            },
        });
        api.addRoutes({
            path: "/v2/{proxy+}",
            methods: [HttpMethod.GET, HttpMethod.POST, HttpMethod.PATCH],
            authorizer: new HttpLambdaAuthorizer("Access", auth, {
                responseTypes: [HttpLambdaResponseType.SIMPLE],
                resultsCacheTtl: Duration.seconds(0),
            }),
            integration: new HttpLambdaIntegration("Data", service),
        });
        (api.defaultStage!.node.defaultChild as CfnStage).defaultRouteSettings =
            { throttlingRateLimit: 50, throttlingBurstLimit: 100 };
        new CfnOutput(this, "Endpoint", { value: api.apiEndpoint });
    }
}
