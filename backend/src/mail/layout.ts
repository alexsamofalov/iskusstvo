import { html, type SafeHtml } from '@nestjs/mail';

/**
 * The site's mail: the wordmark, a serif title, the body and one button. Tables and inline
 * styles, which every mail client renders.
 */
export function layout(page: {
  title: string;
  body: SafeHtml;
  action?: { label: string; url: string };
  footer?: string;
}): SafeHtml {
  const serif = "Georgia, 'Times New Roman', serif";
  const sans = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
  return html`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${page.title}</title>
      </head>
      <body style="margin:0;padding:0;background:#f4f1ea;">
        <table
          role="presentation"
          width="100%"
          cellpadding="0"
          cellspacing="0"
          style="background:#f4f1ea;padding:40px 16px;"
        >
          <tr>
            <td align="center">
              <table
                role="presentation"
                width="100%"
                cellpadding="0"
                cellspacing="0"
                style="max-width:520px;background:#fffdf8;border:1px solid #e4dfd3;"
              >
                <tr>
                  <td
                    style="padding:32px 40px 0;font-family:${serif};font-size:22px;letter-spacing:0.02em;color:#1a1a1a;"
                  >
                    pagesiq
                  </td>
                </tr>
                <tr>
                  <td
                    style="padding:24px 40px 8px;font-family:${serif};font-size:28px;line-height:1.2;color:#1a1a1a;"
                  >
                    ${page.title}
                  </td>
                </tr>
                <tr>
                  <td
                    style="padding:8px 40px;font-family:${sans};font-size:15px;line-height:1.6;color:#3a3a3a;"
                  >
                    ${page.body}
                  </td>
                </tr>
                ${
                  page.action &&
                  html`<tr>
                      <td style="padding:16px 40px 8px;">
                        <a
                          href="${page.action.url}"
                          style="display:inline-block;background:#1a1a1a;color:#fffdf8;font-family:${sans};font-size:15px;text-decoration:none;padding:12px 24px;"
                          >${page.action.label}</a
                        >
                      </td>
                    </tr>
                    <tr>
                      <td
                        style="padding:8px 40px;font-family:${sans};font-size:12px;line-height:1.5;color:#8a8478;word-break:break-all;"
                      >
                        Or open this link: ${page.action.url}
                      </td>
                    </tr>`
                }
                <tr>
                  <td
                    style="padding:24px 40px 32px;font-family:${sans};font-size:12px;line-height:1.5;color:#8a8478;border-top:1px solid #eee9de;"
                  >
                    ${page.footer ?? 'pagesiq · art, music and literature'}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>`;
}
