@extends('emails.layouts.carelink')

@section('page_title', 'Password Reset - PUPBC CareLink')

@section('badge')
  <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#fffbeb;border:1px solid #fde68a;color:#b45309;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">
    Password Reset
  </span>
@endsection

@section('heading', 'Reset Your Password')

@section('content')
  <p style="margin:0 0 14px 0;">
    Hello <strong>{{ $user->first_name ?: 'Student' }}</strong>,
  </p>
  <p style="margin:0 0 18px 0;">
    We received a request to reset the password for your <strong>PUPBC CareLink</strong> account. Use the verification code below to set a new password:
  </p>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px 0;">
    <tr>
      <td align="center" style="background-color:#fff7f8;border:1px dashed #d9778b;border-radius:12px;padding:22px 16px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#9f1239;margin-bottom:8px;">
          Password Reset Code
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
      <td style="background-color:#fef2f2;border-left:3px solid #dc2626;border-radius:6px;padding:12px 14px;font-size:12px;line-height:1.55;color:#7f1d1d;">
        <strong>Security notice:</strong> If you did not request a password reset, no action is required and your password will stay the same. Do not share this code with anyone.
      </td>
    </tr>
  </table>
@endsection
