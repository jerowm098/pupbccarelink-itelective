<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>@yield('page_title', 'PUPBC CareLink')</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f3f4f6;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;box-shadow:0 4px 16px rgba(17,24,39,0.06);">
          {{-- Gold top accent --}}
          <tr>
            <td style="height:4px;background-color:#f4c430;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          {{-- Maroon Brand Header --}}
          <tr>
            <td style="background-color:#7a0019;background:linear-gradient(135deg,#8f001e 0%,#5e0013 100%);padding:24px 28px;text-align:left;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <div style="font-size:20px;font-weight:800;letter-spacing:0.3px;color:#ffffff;line-height:1.2;">
                      PUPBC <span style="color:#f4c430;">CareLink</span>
                    </div>
                    <div style="margin-top:4px;font-size:12px;font-weight:500;color:#fce7eb;letter-spacing:0.2px;">
                      Polytechnic University of the Philippines &ndash; Bi&ntilde;an Campus Clinic
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          {{-- Main Body --}}
          <tr>
            <td style="padding:30px 28px 26px 28px;">
              @hasSection('badge')
                <div style="margin-bottom:14px;">
                  @yield('badge')
                </div>
              @endif

              <h1 style="margin:0 0 14px 0;font-size:21px;font-weight:700;color:#111827;line-height:1.3;">
                @yield('heading')
              </h1>

              <div style="font-size:14px;line-height:1.65;color:#374151;">
                @yield('content')
              </div>
            </td>
          </tr>

          {{-- Footer --}}
          <tr>
            <td style="background-color:#f9fafb;border-top:1px solid #e5e7eb;padding:18px 28px;text-align:left;">
              <div style="font-size:12px;font-weight:600;color:#374151;margin-bottom:4px;">
                PUP Bi&ntilde;an Campus Clinic
              </div>
              <div style="font-size:11px;line-height:1.55;color:#6b7280;">
                Ground Floor, Room 101, Main Academic Building &middot; PUP Bi&ntilde;an Campus<br>
                Clinic Hours: Monday &ndash; Saturday, 8:00 AM &ndash; 5:00 PM (Closed Sundays)<br>
                This is an automated message from PUPBC CareLink. Please do not reply directly to this email.
              </div>
            </td>
          </tr>
        </table>

        <div style="max-width:580px;margin-top:14px;font-size:11px;color:#9ca3af;text-align:center;">
          &copy; {{ date('Y') }} PUPBC CareLink &middot; Campus Health Services
        </div>
      </td>
    </tr>
  </table>
</body>
</html>
