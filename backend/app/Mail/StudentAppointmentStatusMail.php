<?php

namespace App\Mail;

use App\Models\Appointment;
use Illuminate\Mail\Mailable;
use InvalidArgumentException;

class StudentAppointmentStatusMail extends Mailable
{
    public $appointmentId;
    public $referenceNumber;
    public $appointmentDate;
    public $timeSlot;
    public $status;
    public $event;
    public $reason;
    public $title;
    public $eventMessage;
    public $callTimeoutSeconds;
    public $callTimeoutLabel;
    public $studentName;
    public $service;
    public $queueNumber;

    public static function formatCallTimeout(int $seconds): string
    {
        if ($seconds < 60) {
            return $seconds . ' ' . ($seconds === 1 ? 'second' : 'seconds');
        }
        $minutes = intdiv($seconds, 60);
        $rem = $seconds % 60;
        $minLabel = $minutes . ' ' . ($minutes === 1 ? 'minute' : 'minutes');
        if ($rem === 0) {
            return $minLabel;
        }
        return $minLabel . ' and ' . $rem . ' ' . ($rem === 1 ? 'second' : 'seconds');
    }

    public function __construct(Appointment $appointment, ?string $event = null)
    {
        $this->event = $event ?? $appointment->status;
        $titles = [
            'pending' => 'Appointment request received',
            'approved' => 'Appointment approved',
            'rejected' => 'Appointment declined',
            'cancelled' => 'Appointment cancelled',
            'rescheduled' => 'Appointment rescheduled',
            'expired' => 'Appointment expired',
            'reminder' => 'Appointment reminder',
            'checked_in' => 'Queue number assigned',
            'called' => 'The clinic is calling you',
            'completed' => 'Consultation completed',
        ];
        if (!isset($titles[$this->event])) {
            throw new InvalidArgumentException('Unsupported appointment email event.');
        }
        $this->title = $titles[$this->event];
        $this->reason = $this->event === 'rejected' ? $appointment->rejection_reason
            : ($this->event === 'cancelled' ? $appointment->cancellation_reason : null);
        $this->callTimeoutSeconds = \App\Support\ClinicSettings::callTimeoutSeconds();
        $this->callTimeoutLabel = self::formatCallTimeout($this->callTimeoutSeconds);
        $timeoutLabel = $this->callTimeoutLabel;
        $this->studentName = trim((string) optional($appointment->user)->first_name) ?: 'Student';
        $this->service = $appointment->service;
        $this->queueNumber = $appointment->queue_number;
        $messages = [
            'pending' => 'Your appointment request is pending clinic approval. This email does not confirm approval.',
            'approved' => 'Your appointment has been approved by the clinic.',
            'rejected' => 'Your appointment request has been declined by the clinic.',
            'cancelled' => $appointment->cancelled_by
                ? 'Your appointment has been cancelled by the clinic.'
                : 'Your appointment has been cancelled at your request.',
            'rescheduled' => 'The clinic has rescheduled your appointment. Please review the updated schedule below.',
            'expired' => 'Your pending appointment expired because its appointment date has passed.',
            'reminder' => 'Reminder: You have an upcoming approved clinic appointment. Please arrive on time and bring your QR code or Student ID.',
            'checked_in' => 'You have checked in at the clinic. '
                . ($appointment->queue_number ? 'Your queue number is ' . $appointment->queue_number . '. ' : '')
                . 'Please wait for your number to be called.',
            // Sent when the nurse calls or recalls the student from the queue (KioskController).
            'called' => 'The clinic is calling '
                . ($appointment->queue_number ? 'queue number ' . $appointment->queue_number : 'you')
                . ' now. Please proceed to the clinic within ' . $timeoutLabel
                . ', or your queue number will be skipped.',
            'completed' => 'Your clinic consultation has been recorded. You can now view your visit summary and download any issued medical certificates in your Health Records.',
        ];
        $this->eventMessage = $messages[$this->event];

        $this->appointmentId = $appointment->id;
        $this->referenceNumber = $appointment->reference_number;
        $this->appointmentDate = $appointment->appointment_date->format('M j, Y');
        $this->timeSlot = $appointment->time_slot;
        $this->status = $appointment->status;
    }

    public function build()
    {
        return $this->subject($this->title . ' - PUPBC CareLink')
            ->view('emails.student-appointment-status');
    }
}
