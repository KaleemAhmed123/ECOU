// The default provider: pretends to send, records everything.
//
// This is what runs unless someone deliberately sets SMS_PROVIDER, and that
// default is the point — a fresh clone, a test run or a stray click cannot spend
// money or text a stranger. The caller writes the SmsLog row either way, so the
// admin screen shows exactly the same history for a mock run as a real one.

import type { SendRequest, SendResult, SmsProvider } from "./provider.ts";

export class MockSmsProvider implements SmsProvider {
  readonly name = "mock";

  async send(request: SendRequest): Promise<SendResult> {
    // Visible in the dev server output, which is where you look when a demo
    // matched the wrong farmers and you want to know what would have gone out.
    console.log(`[sms:mock] → ${request.to}  ${request.body}`);
    return { to: request.to, ok: true, provider: this.name, providerId: `mock-${Date.now()}` };
  }
}
