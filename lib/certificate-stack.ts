import { Stack, StackProps } from "aws-cdk-lib";
import {
    Certificate,
    CertificateValidation,
} from "aws-cdk-lib/aws-certificatemanager";
import { HostedZone, IHostedZone } from "aws-cdk-lib/aws-route53";
import { Construct } from "constructs";

export class CertificateStack extends Stack {
    readonly zone: IHostedZone;
    readonly certificate: Certificate;

    constructor(
        scope: Construct,
        id: string,
        props: StackProps,
        { domainName, domains }: { domainName: string; domains: string[] },
    ) {
        super(scope, id, props);
        this.zone = HostedZone.fromLookup(this, domainName, {
            domainName,
            privateZone: false,
        });
        this.certificate = new Certificate(this, "site-certificate", {
            domainName: domains[0],
            subjectAlternativeNames: domains.slice(1),
            validation: CertificateValidation.fromDns(this.zone),
        });
    }
}
