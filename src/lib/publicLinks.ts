export interface PublicLinks {
  whatsappUrl: string | null;
  donationUrl: string | null;
  bankTransfer: {
    bankName: string;
    accountName: string;
    accountNumber: string;
  } | null;
  facebookUrl: string | null;
  youtubeUrl: string | null;
}

export const EMPTY_PUBLIC_LINKS: PublicLinks = {
  whatsappUrl: null,
  donationUrl: null,
  bankTransfer: null,
  facebookUrl: null,
  youtubeUrl: null,
};

export async function fetchPublicLinks(): Promise<PublicLinks> {
  try {
    const res = await fetch("/api/public-links");
    if (!res.ok) return EMPTY_PUBLIC_LINKS;
    const data = (await res.json()) as Partial<PublicLinks>;
    const bt = data.bankTransfer;
    return {
      whatsappUrl: typeof data.whatsappUrl === "string" ? data.whatsappUrl : null,
      donationUrl: typeof data.donationUrl === "string" ? data.donationUrl : null,
      bankTransfer:
        bt &&
        typeof bt.bankName === "string" &&
        typeof bt.accountName === "string" &&
        typeof bt.accountNumber === "string"
          ? {
              bankName: bt.bankName,
              accountName: bt.accountName,
              accountNumber: bt.accountNumber,
            }
          : null,
      facebookUrl: typeof data.facebookUrl === "string" ? data.facebookUrl : null,
      youtubeUrl: typeof data.youtubeUrl === "string" ? data.youtubeUrl : null,
    };
  } catch {
    return EMPTY_PUBLIC_LINKS;
  }
}

export function withWhatsAppMessage(baseUrl: string | null, message: string): string | null {
  if (!baseUrl) return null;
  try {
    const url = new URL(baseUrl);
    url.searchParams.set("text", message);
    return url.toString();
  } catch {
    return baseUrl;
  }
}
