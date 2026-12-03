@extends('emails.layouts.carelink')

@php
  $badgeStyles = [
    'called'      => ['label' => 'Now Calling',       'bg' => '#fef2f2', 'border' => '#fecaca', 'color' => '#b91c1c'],
    'checked_in'  => ['label' => 'Checked In',        'bg' => '#eff6ff', 'border' => '#bfdbfe', 'color' => '#1d4ed8'],
    'approved'    => ['label' => 'Approved',          'bg' => '#ecfdf5', 'border' => '#a7f3d0', 'color' => '#047857'],
    'completed'   => ['label' => 'Completed',         'bg' => '#ecfdf5', 'border' => '#a7f3d0', 'color' => '#047857'],
    'pending'     => ['label' => 'Pending Approval',  'bg' => '#fffbeb', 'border' => '#fde68a', 'color' => '#b45309'],
    'rescheduled' => ['label' => 'Rescheduled',       'bg' => '#eef2ff', 'border' => '#c7d2fe', 'color' => '#4338ca'],
    'reminder'    => ['label' => 'Reminder',          'bg' => '#eff6ff', 'border' => '#bfdbfe', 'color' => '#1d4ed8'],
    'rejected'    => ['label' => 'Declined',          'bg' => '#fef2f2', 'border' => '#fecaca', 'color' => '#b91c1c'],
    'cancelled'   => ['label' => 'Cancelled',         'bg' => '#f3f4f6', 'border' => '#d1d5db', 'color' => '#374151'],
    'expired'     => ['label' => 'Expired',           'bg' => '#f3f4f6', 'border' => '#d1d5db', 'color' => '#4b5563'],
  ];
  $badge = $badgeStyles[$event] ?? ['label' => 'Clinic Update', 'bg' => '#fdf2f4', 'border' => '#f5d0d8', 'color' => '#7a0019'];
@endphp

@section('page_title', $title . ' - PUPBC CareLink')

@section('badge')
  <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:{{ $badge['bg'] }};border:1px solid {{ $badge['border'] }};color:{{ $badge['color'] }};font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">
    {{ $badge['label'] }}
  </span>
@endsection

@section('heading', $title)

@section('content')
  <p style="margin:0 0 12px 0;">
    Hello <strong>{{ $studentName ?: 'Student' }}</strong>,
  </p>

  <p style="margin:0 0 18px 0;">
    {{ $eventMessage }}
  </p>

  @if ($event === 'called')
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px 0;">
      <tr>
        <td align="center" style="background-color:#fff7f8;border:2px solid #7a0019;border-radius:12px;padding:20px 16px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#9f1239;margin-bottom:6px;">
            Your Queue Number
          </div>
          <div style="font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:900;letter-spacing:3px;color:#7a0019;line-height:1.1;">
            {{ $queueNumber ?: 'NOW CALLING' }}
          </div>
          <div style="margin-top:12px;display:inline-block;padding:6px 14px;border-radius:999px;background-color:#7a0019;color:#ffffff;font-size:12px;font-weight:700;">
            Arrive within {{ $callTimeoutLabel }} or your number will be skipped
          </div>
        </td>
      </tr>
    </table>
  @elseif ($event === 'checked_in' && $queueNumber)
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px 0;">
      <tr>
        <td align="center" style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:18px 16px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#1d4ed8;margin-bottom:6px;">
            Assigned Queue Number
          </div>
          <div style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:800;letter-spacing:3px;color:#1e3a8a;line-height:1.1;">
            {{ $queueNumber }}
          </div>
          <div style="margin-top:8px;font-size:12px;color:#3b82f6;">
            Please wait nearby for your number to be called.
          </div>
        </td>
      </tr>
    </table>
  @endif

  {{-- Appointment Details Card --}}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px 0;background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="padding:14px 16px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:#6b7280;margin-bottom:10px;">
          Appointment Summary
        </div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13px;line-height:1.5;">
          <tr>
            <td style="padding:5px 0;color:#6b7280;width:120px;">Reference</td>
            <td style="padding:5px 0;color:#111827;font-weight:700;font-family:'Courier New',Courier,monospace;">{{ $referenceNumber }}</td>
          </tr>
          @if (!empty($service))
          <tr>
            <td style="padding:5px 0;color:#6b7280;border-top:1px solid #e5e7eb;">Service</td>
            <td style="padding:5px 0;color:#111827;font-weight:600;border-top:1px solid #e5e7eb;">{{ $service }}</td>
          </tr>
          @endif
          <tr>
            <td style="padding:5px 0;color:#6b7280;border-top:1px solid #e5e7eb;">Schedule</td>
            <td style="padding:5px 0;color:#111827;font-weight:600;border-top:1px solid #e5e7eb;">{{ $appointmentDate }} at {{ $timeSlot }} (Asia/Manila)</td>
          </tr>
          <tr>
            <td style="padding:5px 0;color:#6b7280;border-top:1px solid #e5e7eb;">Location</td>
            <td style="padding:5px 0;color:#111827;font-weight:600;border-top:1px solid #e5e7eb;">Ground Floor, Room 101, Main Academic Building</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

  @if ($reason)
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px 0;">
      <tr>
        <td style="background-color:#fffbeb;border-left:3px solid #d97706;border-radius:6px;padding:12px 14px;font-size:12px;line-height:1.55;color:#92400e;">
          Sign in to <strong>PUPBC CareLink</strong> to view the reason securely.
        </td>
      </tr>
    </table>
  @endif

  <p style="margin:0;font-size:13px;color:#6b7280;">
    Sign in to <strong>PUPBC CareLink</strong> anytime to view your appointments, QR code, and clinic notifications.
  </p>
@endsection
