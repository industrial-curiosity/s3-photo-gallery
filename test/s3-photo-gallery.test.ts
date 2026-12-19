import { expect, test } from "@jest/globals";
import loadSensitiveJson from "../bin/load-sensitive-json";

test("stack initialization requires an account and resolves it from the environment", () => {
    const previous = process.env.AWS_ACCOUNT_NO;
    try {
        delete process.env.AWS_ACCOUNT_NO;
        expect(() => loadSensitiveJson("lib/stacks.json")).toThrow(
            'Missing environment variable "AWS_ACCOUNT_NO"',
        );

        process.env.AWS_ACCOUNT_NO = "000000000000";
        const stacks = loadSensitiveJson("lib/stacks.json");
        expect(stacks["prod-us"].account).toBe("000000000000");
        expect(stacks["prod-us"]).toMatchObject({
            domainName: "industrialcuriosity.com",
            subdomainNames: ["photos"],
            isNakedDomainTarget: false,
        });
        expect(stacks["prod-us"].api).toBeUndefined();
    } finally {
        if (previous === undefined) delete process.env.AWS_ACCOUNT_NO;
        else process.env.AWS_ACCOUNT_NO = previous;
    }
});
