@extends('emails.layouts.carelink')

@section('page_title', 'Email Verification - PUPBC CareLink')

@section('badge')
  <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#fdf2f4;border:1px solid #f5d0d8;color:#7a0019;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">
    Email Verification
  </span>
@endsection

@section('heading', 'Verify Your Email Address')

@section('content')
  <p style="margin:0 0 14px 0;">
    Hello <strong>{{ $user->first_name ?: 'Student' }}</strong>,
  </p>
  <p style="margin:0 0 18px 0;">
    Welcome to <strong>PUPBC CareLink</strong>. Enter the 6-digit verification code below to finish creating your student clinic account:
  </p>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px 0;">
    <tr>
      <td align="center" style="background-color:#fff7f8;border:1px dashed #d9778b;border-radius:12px;padding:22px 16px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#9f1239;margin-bottom:8px;">
          One-Time Verification Code
        </div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#7a0019;line-height:1.1;padding-left:10px;">
          {{ $otp }}
        </div>
        <div style="margin-top:10px;font-size:12px;color:#6b7280;">
          Valid for <strong style="color:#111827;">10 minutes</strong>
        </div>
      </td>
    </tr>
  </table>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px 0;">
    <tr>
      <td style="background-color:#f9fafb;border-left:3px solid #7a0019;border-radius:6px;padding:12px 14px;font-size:12px;line-height:1.55;color:#4b5563;">
        <strong>Security reminder:</strong> Never share this code with anyone. PUP Bi&ntilde;an Campus Clinic staff will never ask for your verification code.
      </td>
    </tr>
  </table>

  <p style="margin:0;font-size:13px;color:#6b7280;">
    If you did not register for a PUPBC CareLink account, you can safely ignore this email.
  </p>
@endsection
