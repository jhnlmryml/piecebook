import "server-only";

import nodemailer from "nodemailer";

type OrderReceipt = {
  id: string;
  buyer_name: string;
  seller_name: string;
  listing_title: string;
  listing_photos: string[];
  quantity: number;
  total_price: number;
};

type OrderEmailContent = {
  to: string;
  subject: string;
  preview: string;
  recipientName: string;
  heading: string;
  message: string;
  itemImageUrl: string | null;
  itemTitle: string;
  quantity: number;
  amount: string;
  orderId: string;
};

function cleanInline(value: string, maxLength = 200) {
  return value.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLength);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

function getEmailImageUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const imageUrl = new URL(value);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl || imageUrl.protocol !== "https:") return null;
    if (imageUrl.origin !== new URL(supabaseUrl).origin) return null;
    return imageUrl.toString();
  } catch {
    return null;
  }
}

function renderOrderEmail(content: OrderEmailContent) {
  const recipientName = escapeHtml(content.recipientName);
  const heading = escapeHtml(content.heading);
  const message = escapeHtml(content.message);
  const itemTitle = escapeHtml(content.itemTitle);
  const orderId = escapeHtml(content.orderId);
  const preheader = escapeHtml(content.preview);
  const amount = escapeHtml(content.amount);
  const itemImage = content.itemImageUrl
    ? `<td width="104" valign="top" style="width:104px;padding-right:16px;"><img src="${escapeHtml(content.itemImageUrl)}" width="88" height="88" alt="${itemTitle}" style="display:block;width:88px;height:88px;border:1px solid #e1e5ef;border-radius:10px;background:#f0f2f8;object-fit:cover;"></td>`
    : "";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${escapeHtml(content.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f3f5fa;color:#171b2b;font-family:Arial,Helvetica,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#f3f5fa;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e1e5ef;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:22px 32px;background:#2563eb;color:#ffffff;">
                <div style="font-size:20px;font-weight:700;letter-spacing:-0.4px;">Piecebook</div>
                <div style="padding-top:4px;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#dbeafe;">Marketplace</div>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 12px;">
                <div style="display:inline-block;padding:6px 10px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">Order update</div>
                <h1 style="margin:18px 0 12px;color:#171b2b;font-size:28px;line-height:1.2;letter-spacing:-0.6px;">${heading}</h1>
                <p style="margin:0;color:#3f4658;font-size:16px;line-height:1.65;">Hi ${recipientName}, ${message}</p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px 32px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border:1px solid #e1e5ef;border-radius:12px;">
                  <tr>
                    <td style="padding:18px 20px;border-bottom:1px solid #e1e5ef;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                        <tr>
                          ${itemImage}
                          <td valign="middle">
                            <div style="color:#666b7d;font-size:12px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;">Item</div>
                            <div style="padding-top:7px;color:#171b2b;font-size:16px;font-weight:700;line-height:1.45;">${itemTitle}</div>
                            <div style="padding-top:4px;color:#666b7d;font-size:14px;">Quantity: ${content.quantity}</div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:16px 20px;border-bottom:1px solid #e1e5ef;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                        <tr>
                          <td style="color:#666b7d;font-size:14px;">Order total</td>
                          <td align="right" style="color:#171b2b;font-size:18px;font-weight:700;">${amount}</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:14px 20px;">
                      <div style="color:#666b7d;font-size:12px;">Order reference</div>
                      <div style="padding-top:5px;color:#3f4658;font-size:13px;font-family:Consolas,'Courier New',monospace;word-break:break-all;">${orderId}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px;background:#f8f9fc;border-top:1px solid #e1e5ef;color:#666b7d;font-size:12px;line-height:1.6;">
                This is an automatic order notification from Piecebook Marketplace. Keep this email for your records.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `PIECEBOOK MARKETPLACE — ORDER UPDATE`,
    "",
    `Hi ${content.recipientName},`,
    content.message,
    "",
    `Item: ${content.itemTitle}`,
    ...(content.itemImageUrl ? [`Item image: ${content.itemImageUrl}`] : []),
    `Quantity: ${content.quantity}`,
    `Order total: ${content.amount}`,
    `Order reference: ${content.orderId}`,
    "",
    "This is an automatic order notification from Piecebook Marketplace. Keep this email for your records.",
  ].join("\n");

  return { html, text };
}

export async function sendMarketplaceOrderEmails(
  order: OrderReceipt,
  buyerEmail: string | null,
  sellerEmail: string,
  currency: string,
) {
  const user = process.env.GMAIL_USER?.trim();
  const password = process.env.GMAIL_APP_PASSWORD?.trim();
  if (!user || !password) return;

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass: password },
  });
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(Number(order.total_price));
  const safeTitle = cleanInline(order.listing_title);
  const safeBuyerName = cleanInline(order.buyer_name, 100);
  const safeSellerName = cleanInline(order.seller_name, 100);
  const safeOrderId = cleanInline(order.id.toUpperCase(), 100);
  const itemImageUrl = getEmailImageUrl(order.listing_photos?.[0]);
  const messages = [
    ...(buyerEmail
      ? [
          {
            to: buyerEmail,
            subject: `Piecebook order confirmed: ${safeTitle}`,
            preview: `Your payment for ${safeTitle} is confirmed.`,
            recipientName: safeBuyerName,
            heading: "Your order is confirmed",
            message: `your payment for ${safeTitle} is confirmed.`,
            itemImageUrl,
            itemTitle: safeTitle,
            quantity: order.quantity,
            amount,
            orderId: safeOrderId,
          },
        ]
      : []),
    {
      to: sellerEmail,
      subject: `Your Piecebook item sold: ${safeTitle}`,
      preview: `${safeBuyerName} purchased ${safeTitle}.`,
      recipientName: safeSellerName,
      heading: "You made a sale",
      message: `${safeBuyerName} purchased ${safeTitle}.`,
      itemImageUrl,
      itemTitle: safeTitle,
      quantity: order.quantity,
      amount,
      orderId: safeOrderId,
    },
  ];

  const results = await Promise.allSettled(
    messages.map((message) => {
      const { html, text } = renderOrderEmail(message);
      return transporter.sendMail({
        from: `Piecebook Marketplace <${user}>`,
        to: message.to,
        subject: message.subject,
        html,
        text,
      });
    }),
  );
  if (results.some((result) => result.status === "rejected")) {
    console.error("One or more paid marketplace order emails could not be delivered.");
  }
}
