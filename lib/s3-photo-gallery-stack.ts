import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
// import * as sqs from 'aws-cdk-lib/aws-sqs';

export class S3PhotoGalleryStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps, customOptions?: any) {
    super(scope, id, props);
    customOptions = customOptions ?? {};

    // The code that defines your stack goes here

    // example resource
    // const queue = new sqs.Queue(this, 'S3PhotoGalleryQueue', {
    //   visibilityTimeout: cdk.Duration.seconds(300)
    // });
  }
}
