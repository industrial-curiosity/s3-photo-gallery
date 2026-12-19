import { CfnOutput, Stack } from "aws-cdk-lib";
import { Bucket, BlockPublicAccess } from "aws-cdk-lib/aws-s3";
import {
    Distribution,
    CachePolicy,
    ViewerProtocolPolicy,
    ResponseHeadersPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { S3BucketOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import {
    BucketDeployment,
    Source,
    CacheControl,
} from "aws-cdk-lib/aws-s3-deployment";
import {
    ARecord,
    HostedZone,
    IHostedZone,
    RecordTarget,
} from "aws-cdk-lib/aws-route53";
import { CloudFrontTarget } from "aws-cdk-lib/aws-route53-targets";
import { Certificate } from "aws-cdk-lib/aws-certificatemanager";

export interface SiteOptions {
    managed?: {
        domains: string[];
        certificate: Certificate;
        zone: IHostedZone;
    };
    domain?: string;
    zoneId?: string;
    zoneName?: string;
    certificateArn?: string;
}
export function website(stack: Stack, site: SiteOptions) {
    const { domain, zoneId, zoneName, certificateArn } = site;
    if (
        [domain, zoneId, zoneName, certificateArn].some(Boolean) &&
        !(
            domain &&
            zoneId &&
            zoneName &&
            certificateArn?.includes(":acm:us-east-1:") &&
            (domain === zoneName || domain.endsWith("." + zoneName))
        )
    )
        throw Error(
            "Supply matching domain, zoneId, zoneName and us-east-1 certificateArn",
        );
    const bucket = new Bucket(stack, "Shell", {
        blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
        enforceSSL: true,
    });
    const distribution = new Distribution(stack, "Website", {
        defaultRootObject: "index.html",
        domainNames: site.managed?.domains ?? (domain ? [domain] : undefined),
        certificate:
            site.managed?.certificate ??
            (certificateArn
                ? Certificate.fromCertificateArn(
                      stack,
                      "Certificate",
                      certificateArn,
                  )
                : undefined),
        defaultBehavior: {
            origin: S3BucketOrigin.withOriginAccessControl(bucket),
            viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
            cachePolicy: CachePolicy.CACHING_DISABLED,
            responseHeadersPolicy: ResponseHeadersPolicy.SECURITY_HEADERS,
        },
    });
    if (site.managed) {
        const { domains, zone } = site.managed;
        domains.forEach(
            (recordName, index) =>
                new ARecord(stack, "WebsiteAlias" + index, {
                    zone,
                    recordName,
                    target: RecordTarget.fromAlias(
                        new CloudFrontTarget(distribution),
                    ),
                }),
        );
    }
    if (domain && zoneId && zoneName)
        new ARecord(stack, "Alias", {
            zone: HostedZone.fromHostedZoneAttributes(stack, "Zone", {
                hostedZoneId: zoneId,
                zoneName,
            }),
            recordName: domain,
            target: RecordTarget.fromAlias(new CloudFrontTarget(distribution)),
        });
    const assets = new BucketDeployment(stack, "Assets", {
        destinationBucket: bucket,
        sources: [Source.asset(".gallery-build/assets")],
        prune: false,
        cacheControl: [CacheControl.immutable()],
    });
    const release = new BucketDeployment(stack, "Release", {
        destinationBucket: bucket,
        sources: [Source.asset(".gallery-build/release")],
        prune: false,
        cacheControl: [CacheControl.noStore()],
    });
    release.node.addDependency(assets);
    const origin =
        "https://" +
        (site.managed?.domains[0] ||
            domain ||
            distribution.distributionDomainName);
    new CfnOutput(stack, "SiteOrigin", { value: origin });
    return origin;
}
