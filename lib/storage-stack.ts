import {
    CfnOutput,
    Duration,
    RemovalPolicy,
    Stack,
    StackProps,
} from "aws-cdk-lib";
import {
    AttributeType,
    Billing,
    ProjectionType,
    TableV2,
} from "aws-cdk-lib/aws-dynamodb";
import {
    BlockPublicAccess,
    Bucket,
    BucketEncryption,
} from "aws-cdk-lib/aws-s3";
import { Construct } from "constructs";
import type { Binding } from "./s3-photo-gallery-stack";

export class StorageStack extends Stack {
    constructor(
        scope: Construct,
        id: string,
        props: StackProps,
        binding: Binding,
    ) {
        super(scope, id, props);
        const { prefix, library, catalogId, generation } = binding;
        const root = prefix + "/" + library + "/";
        if (
            !root
                .slice(0, -1)
                .split("/")
                .every(
                    (part) =>
                        /^[-a-zA-Z0-9_.]+$/.test(part) &&
                        part !== "." &&
                        part !== "..",
                ) ||
            library.includes("/") ||
            !catalogId ||
            generation !== "1"
        )
            throw Error("Invalid standalone storage binding");
        const bucket = new Bucket(this, "Originals", {
            versioned: true,
            encryption: BucketEncryption.S3_MANAGED,
            blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
            removalPolicy: RemovalPolicy.RETAIN,
            lifecycleRules: ["media/", "thumbnails/v1/"].map((path) => ({
                prefix: root + path,
                abortIncompleteMultipartUploadAfter: Duration.days(7),
            })),
        });
        const key = (name: string) => ({ name, type: AttributeType.STRING });
        const table = new TableV2(this, "Catalog", {
            partitionKey: key("PK"),
            sortKey: key("SK"),
            billing: Billing.onDemand(),
            deletionProtection: true,
            removalPolicy: RemovalPolicy.RETAIN,
            globalSecondaryIndexes: [
                {
                    indexName: "Browse",
                    partitionKey: key("browsePK"),
                    sortKey: key("browseSK"),
                    projectionType: ProjectionType.KEYS_ONLY,
                },
            ],
        });
        new CfnOutput(this, "Bucket", { value: bucket.bucketName });
        new CfnOutput(this, "Table", { value: table.tableName });
        new CfnOutput(this, "CatalogId", { value: catalogId });
        new CfnOutput(this, "LibraryRoot", { value: root });
    }
}
