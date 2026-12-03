@extends('emails.layouts.carelink')

@section('page_title', $title . ' - PUPBC CareLink')

@section('badge')
  <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#fdf2f4;border:1px solid #f5d0d8;color:#7a0019;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">
    Nurse Portal Alert
  </span>
@endsection

@section('heading', $title)

@section('content')
  <p style="margin:0 0 14px 0;">
    Hello Clinic Staff,
  </p>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px 0;background-color:#f9fafb;border:1px solid #e5e7eb;border-left:4px solid #7a0019;border-radius:8px;">
    <tr>
      <td style="padding:16px 18px;font-size:14px;line-height:1.6;color:#1f2937;">
        {{ $body }}
      </td>
    </tr>
  </table>

  <p style="margin:0 0 10px 0;font-size:13px;color:#374151;">
    Sign in to the <strong>PUPBC CareLink Nurse Portal</strong> to review the full details and take action.
  </p>
  <p style="margin:0;font-size:12px;color:#6b7280;">
    You are receiving this email because you have an active nurse account on PUPBC CareLink.
  </p>
@endsection
