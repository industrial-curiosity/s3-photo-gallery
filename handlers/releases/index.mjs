import {
    DeleteObjectsCommand,
    GetObjectCommand,
    ListObjectsV2Command,
    S3Client,
} from "@aws-sdk/client-s3";

const tagPattern = /^\d{6}\.\d{4}-[a-f0-9]{12}$/;
const manifest = "release.json";
const firstRelease = "none";
const prefixes = ["v/", "sw-"];
const batchSize = 1000;

function validTag(value) {
    if (typeof value !== "string" || !tagPattern.test(value))
        throw Error("Invalid website release tag. Check release.json.");
    return value;
}

function owner(key) {
    const tag =
        /^v\/([^/]+)\/(?:industrial-curiosity\.png|[a-zA-Z0-9_.-]+\.(?:html|css|svg|mjs|js|webmanifest))$/.exec(
            key,
        )?.[1] ?? /^sw-([^/]+)\.js$/.exec(key)?.[1];
    return tagPattern.test(tag) ? tag : undefined;
}

export function createHandler(bucket, send) {
    async function published() {
        const response = await send(
            new GetObjectCommand({ Bucket: bucket, Key: manifest }),
        );
        return validTag(
            JSON.parse(await response.Body.transformToString()).tag,
        );
    }

    async function capture() {
        // A prefix-scoped ListBucket grant avoids relying on a missing GET returning 404.
        const page = await send(
            new ListObjectsV2Command({
                Bucket: bucket,
                Prefix: manifest,
                MaxKeys: 1,
            }),
        );
        if (page.Contents?.[0]?.Key !== manifest) return firstRelease;
        return published();
    }

    async function obsolete(keep) {
        const keys = [];
        for (const Prefix of prefixes) {
            let token;
            do {
                const page = await send(
                    new ListObjectsV2Command({
                        Bucket: bucket,
                        Prefix,
                        ContinuationToken: token,
                    }),
                );
                for (const { Key } of page.Contents ?? []) {
                    const tag = owner(Key);
                    if (tag && !keep.has(tag)) keys.push({ Key });
                }
                if (
                    page.IsTruncated &&
                    (!page.NextContinuationToken ||
                        token === page.NextContinuationToken)
                )
                    throw Error("Incomplete website asset listing.");
                token = page.IsTruncated
                    ? page.NextContinuationToken
                    : undefined;
            } while (token);
        }
        return keys;
    }

    return async (event) => {
        const { RequestType, ResourceProperties: props } = event;
        if (RequestType === "Delete") return {};
        if (!["Create", "Update"].includes(RequestType) || !bucket)
            throw Error("Invalid website deployment request.");
        const tag = validTag(props.Tag);
        if (props.Phase === "Capture")
            return { Data: { Previous: await capture() } };
        if (props.Phase !== "Cleanup") throw Error("Invalid release phase.");
        if (props.Previous === firstRelease || tag === props.Previous)
            return {};
        const previous = validTag(props.Previous);
        if ((await published()) !== tag) return {};
        const keys = await obsolete(new Set([tag, previous]));
        for (let i = 0; i < keys.length; i += batchSize) {
            if ((await published()) !== tag) return {};
            const result = await send(
                new DeleteObjectsCommand({
                    Bucket: bucket,
                    Delete: {
                        Objects: keys.slice(i, i + batchSize),
                        Quiet: true,
                    },
                }),
            );
            if (result.Errors?.length)
                throw Error(
                    "Some obsolete website assets could not be removed. Check bucket permissions and retry.",
                );
        }
        return {};
    };
}

const storage = new S3Client({});
export const handler = createHandler(process.env.WEBSITE_BUCKET, (command) =>
    storage.send(command),
);
