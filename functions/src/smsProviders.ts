export type SmsProviderType = 'arkesel' | 'hubtel' | 'twilio';

export interface SmsSecrets {
  arkeselApiKey?: string;
  hubtelClientId?: string;
  hubtelClientSecret?: string;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioFromNumber?: string;
}

export interface SendSmsResult {
  success: boolean;
  providerMessageId?: string;
  error?: string;
}

export function normalizePhoneNumber(rawPhone: string, defaultCountryCode = '+233'): string {
  const cleaned = rawPhone.replace(/[^\d+]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return cleaned;
  }
  if (cleaned.startsWith('00')) {
    return '+' + cleaned.slice(2);
  }
  if (cleaned.startsWith('0') && cleaned.length >= 9) {
    return defaultCountryCode + cleaned.slice(1);
  }
  if (cleaned.startsWith('233') && cleaned.length >= 12) {
    return '+' + cleaned;
  }
  return defaultCountryCode + cleaned;
}

export function renderSmsTemplate(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => variables[key] ?? '');
}

export function maskSecret(value?: string): string {
  if (!value || value.length < 6) return value ? '••••••' : '';
  return `${value.slice(0, 3)}••••${value.slice(-4)}`;
}

export async function dispatchSmsViaProvider(params: {
  provider: SmsProviderType;
  senderId: string;
  to: string;
  message: string;
  secrets: SmsSecrets;
}): Promise<SendSmsResult> {
  const { provider, senderId, to, message, secrets } = params;
  const e164Phone = normalizePhoneNumber(to);
  if (!e164Phone) {
    return { success: false, error: 'Invalid recipient phone number.' };
  }

  try {
    if (provider === 'arkesel') {
      if (!secrets.arkeselApiKey) {
        return { success: false, error: 'Arkesel API key is not configured.' };
      }
      const recipient = e164Phone.replace(/^\+/, '');
      const response = await fetch('https://sms.arkesel.com/api/v2/sms/send', {
        method: 'POST',
        headers: {
          'api-key': secrets.arkeselApiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: senderId.slice(0, 11),
          message,
          recipients: [recipient],
        }),
      });
      const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok || json.status === 'error') {
        return {
          success: false,
          error: typeof json.message === 'string' ? json.message : `Arkesel HTTP ${response.status}`,
        };
      }
      const dataArr = Array.isArray(json.data) ? json.data : [];
      const firstItem = (dataArr[0] ?? {}) as Record<string, unknown>;
      return {
        success: true,
        providerMessageId: typeof firstItem.id === 'string' ? firstItem.id : 'arkesel-accepted',
      };
    }

    if (provider === 'hubtel') {
      if (!secrets.hubtelClientId || !secrets.hubtelClientSecret) {
        return { success: false, error: 'Hubtel Client ID / Secret are not configured.' };
      }
      const authHeader = Buffer.from(
        `${secrets.hubtelClientId}:${secrets.hubtelClientSecret}`
      ).toString('base64');
      const recipient = e164Phone.replace(/^\+/, '');
      const response = await fetch('https://smsc.hubtel.com/v1/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          From: senderId.slice(0, 11),
          To: recipient,
          Content: message,
        }),
      });
      const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        return {
          success: false,
          error: typeof json.message === 'string' ? json.message : `Hubtel HTTP ${response.status}`,
        };
      }
      return {
        success: true,
        providerMessageId:
          typeof json.messageId === 'string' ? json.messageId : 'hubtel-accepted',
      };
    }

    if (provider === 'twilio') {
      if (!secrets.twilioAccountSid || !secrets.twilioAuthToken) {
        return { success: false, error: 'Twilio Account SID / Auth Token are not configured.' };
      }
      const authHeader = Buffer.from(
        `${secrets.twilioAccountSid}:${secrets.twilioAuthToken}`
      ).toString('base64');
      const form = new URLSearchParams({
        To: e164Phone,
        From: secrets.twilioFromNumber || senderId,
        Body: message,
      });
      const response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
          secrets.twilioAccountSid
        )}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        }
      );
      const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        return {
          success: false,
          error: typeof json.message === 'string' ? json.message : `Twilio HTTP ${response.status}`,
        };
      }
      return {
        success: true,
        providerMessageId: typeof json.sid === 'string' ? json.sid : 'twilio-accepted',
      };
    }

    return { success: false, error: `Unsupported SMS provider: ${String(provider)}` };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected network error calling SMS provider',
    };
  }
}

