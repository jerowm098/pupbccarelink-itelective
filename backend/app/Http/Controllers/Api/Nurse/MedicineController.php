<?php

namespace App\Http\Controllers\Api\Nurse;

use App\Http\Controllers\Controller;
use App\Support\DatabaseSearch;
use App\Support\TextRules;
use App\Support\TimeGuard;
use App\Models\Medicine;
use App\Models\MedicineBatch;
use App\Models\MedicineStockMovement;
use App\Models\Notification;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class MedicineController extends Controller
{
    public function index(Request $request)
    {
        $query = Medicine::query();

        if ($request->search) {
            $query->where(function ($q) use ($request) {
                $q->where('name', DatabaseSearch::like($q), "%{$request->search}%")
                  ->orWhere('generic_name', DatabaseSearch::like($q), "%{$request->search}%")
                  ->orWhere('manufacturer', DatabaseSearch::like($q), "%{$request->search}%")
                  ->orWhere('category', DatabaseSearch::like($q), "%{$request->search}%");
            });
        }

        if ($request->category) {
            $query->where('category', $request->category);
        }

        if ($request->low_stock) {
            $query->lowStock();
        }

        if ($request->expiring_soon) {
            $query->expiringSoon();
        }

        if ($request->boolean('expired')) {
            $query->expired();
        }

        // The Stock Status filter: the same five states the status badge shows (see `status` below).
        if ($request->status) {
            $this->whereStatus($query, (string) $request->status);
        }

        // The inventory page filters stock and expiry apart, so a medicine that is low on stock
        // and also expiring shows up under both (the older `status` above gives each row one state only).
        if ($request->stock) {
            $this->whereStock($query, (string) $request->stock);
        }
        if ($request->expiry) {
            $this->whereExpiry($query, (string) $request->expiry);
        }

        // sort: name (default), expiry (soonest first, medicines without a date last) or stock (lowest first).
        if ($request->sort === 'expiry') {
            $query->orderByRaw('CASE WHEN ' . Medicine::EFFECTIVE_EXPIRY_SQL . ' IS NULL THEN 1 ELSE 0 END')
                ->orderByRaw(Medicine::EFFECTIVE_EXPIRY_SQL);
        } elseif ($request->sort === 'stock') {
            $query->orderBy('quantity');
        }

        $perPage = min(max((int) $request->input('per_page', 20), 1), 100);
        /** @var LengthAwarePaginator $medicines */
        $medicines = $query->orderBy('name')->paginate($perPage);

        // One query for the whole page: compute usable vs expired stock and earliest unexpired expiry per medicine.
        $allPageBatches = MedicineBatch::whereIn('medicine_id', $medicines->getCollection()->pluck('id'))
            ->where('quantity', '>', 0)
            ->get(['medicine_id', 'quantity', 'expiry_date'])
            ->groupBy('medicine_id');

        $todayDate = today();

        $medicines->getCollection()->transform(function ($medicine) use ($allPageBatches, $todayDate) {
            /** @var Medicine $medicine */
            $batches = $allPageBatches->get($medicine->id, collect());
            $batchedTotal = (int) $batches->sum('quantity');
            $expiredBatches = $batches->filter(fn ($b) => $b->expiry_date && $b->expiry_date->isBefore($todayDate));
            $activeBatches = $batches->filter(fn ($b) => ! $b->expiry_date || ! $b->expiry_date->isBefore($todayDate));

            $unbatched = max(0, (int) $medicine->quantity - $batchedTotal);
            $unbatchedExpired = ($unbatched > 0 && $medicine->expiry_date && $medicine->expiry_date->isBefore($todayDate))
                ? $unbatched
                : 0;

            $expiredQty = (int) $expiredBatches->sum('quantity') + $unbatchedExpired;
            $usableQty = max(0, (int) $medicine->quantity - $expiredQty);

            // Earliest unexpired batch expiry first; fall back to earliest expired batch or medicine's own expiry.
            $nextActiveExpiry = $activeBatches->whereNotNull('expiry_date')->min('expiry_date');
            $nextAnyExpiry = $batches->whereNotNull('expiry_date')->min('expiry_date');
            $expiry = $nextActiveExpiry
                ? Carbon::parse($nextActiveExpiry)
                : ($nextAnyExpiry ? Carbon::parse($nextAnyExpiry) : $medicine->expiry_date);

            $medicine->usable_quantity = $usableQty;
            $medicine->expired_quantity = $expiredQty;
            $medicine->has_expired_batches = $expiredQty > 0;
            $medicine->next_expiry = $expiry ? $expiry->toDateString() : null;
            $medicine->batch_count = $batches->count();
            $medicine->is_out_of_stock = $usableQty <= 0;
            $medicine->is_low_stock = $usableQty > 0 && $usableQty <= $medicine->minimum_stock;
            $medicine->is_expired = ($usableQty <= 0 && $expiredQty > 0) || ($usableQty <= 0 && $expiry && $expiry->isBefore($todayDate));
            $medicine->is_expiring_soon = $expiry
                && ! $medicine->is_expired
                && ! $expiry->isBefore($todayDate)
                && $expiry->lessThanOrEqualTo(now()->addMonths(3));
            // One state per medicine, strongest first: expired, out of stock, low stock, expiring soon, then OK.
            $medicine->status = $medicine->is_expired ? 'expired'
                : ($medicine->is_out_of_stock ? 'out_of_stock'
                : ($medicine->is_low_stock ? 'low_stock'
                : ($medicine->is_expiring_soon ? 'expiring_soon' : 'ok')));
            // Stock and expiry apart, for the two badges on the inventory page.
            $medicine->stock_status = $medicine->is_out_of_stock ? 'out_of_stock' : ($medicine->is_low_stock ? 'low_stock' : 'in_stock');
            $medicine->days_to_expiry = $expiry ? (int) round($todayDate->diffInDays($expiry->copy()->startOfDay(), false)) : null;
            // expired: the date has passed; today: it is the expiry date; soon: within three months.
            $medicine->expiry_status = ! $expiry ? null
                : ($medicine->days_to_expiry < 0 ? 'expired'
                : ($medicine->days_to_expiry === 0 ? 'today'
                : ($medicine->is_expiring_soon ? 'soon' : 'ok')));
            return $medicine;
        });

        return response()->json([
            'success' => true,
            'data' => $medicines
        ]);
    }

    /*
     * The Stock Status filter. Each state excludes the stronger ones above it, so the list matches
     * the badge shown on every row: a medicine that is expired is only "expired", not also "low stock".
     */
    private function whereStatus($query, string $status): void
    {
        $notExpired = fn ($q) => $q->whereNotIn('medicines.id', Medicine::query()->expired()->select('medicines.id'));
        $wellStocked = fn ($q) => $q->whereColumn('medicines.quantity', '>', 'medicines.minimum_stock');

        switch ($status) {
            case 'expired':
                $query->expired();
                break;
            case 'out_of_stock':
                $query->where('medicines.quantity', '<=', 0);
                $notExpired($query);
                break;
            case 'low_stock':
                $query->where('medicines.quantity', '>', 0)->whereColumn('medicines.quantity', '<=', 'medicines.minimum_stock');
                $notExpired($query);
                break;
            case 'expiring_soon':
                $wellStocked($query);
                $notExpired($query);
                $query->expiringSoon();
                break;
            case 'in_stock':
                $wellStocked($query);
                $notExpired($query);
                $query->whereNotIn('medicines.id', Medicine::query()->expiringSoon()->select('medicines.id'));
                break;
        }
    }

    /* The Stock filter: stock only, whatever the expiry date. */
    private function whereStock($query, string $stock): void
    {
        switch ($stock) {
            case 'in_stock':
                $query->whereColumn('medicines.quantity', '>', 'medicines.minimum_stock')->where('medicines.quantity', '>', 0);
                break;
            case 'low_stock':
                $query->where('medicines.quantity', '>', 0)->whereColumn('medicines.quantity', '<=', 'medicines.minimum_stock');
                break;
            case 'out_of_stock':
                $query->where('medicines.quantity', '<=', 0);
                break;
        }
    }

    /* The Expiry filter: expired (date passed), today (expires today) or soon (after today, within three months). */
    private function whereExpiry($query, string $expiry): void
    {
        switch ($expiry) {
            case 'expired':
                $query->expired();
                break;
            case 'today':
                $query->expiresToday();
                break;
            case 'soon':
                $query->expiringSoon()
                    ->whereNotIn('medicines.id', Medicine::query()->expired()->select('medicines.id'))
                    ->whereNotIn('medicines.id', Medicine::query()->expiresToday()->select('medicines.id'));
                break;
        }
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'generic_name' => 'nullable|string|max:255',
            'manufacturer' => 'nullable|string|max:150',
            'category' => 'nullable|string|max:100',
            'quantity' => 'required|integer|min:1',
            'minimum_stock' => 'nullable|integer|min:0',
            'unit' => 'nullable|string|max:50',
            'dosage' => 'nullable|string|max:100',
            'expiry_date' => TimeGuard::nursePortalBypassed() ? 'nullable|date' : 'nullable|date|after_or_equal:today',
            'description' => 'nullable|string|max:200',
            'lot_number' => 'nullable|string|max:100',
            'batch_date' => 'nullable|date',
            'reference' => 'nullable|string|max:150',
            'supplier' => 'nullable|string|max:150',
        ]);
        TextRules::check($request->all(), array_fill_keys(['name', 'generic_name', 'manufacturer', 'dosage', 'description', 'lot_number', 'reference', 'supplier'], TextRules::TEXT));

        $this->ensureUniqueName($validated['name']);

        // Auto-create an initial batch for starting stock so 100% of inventory is batch-tracked from Day 1.
        $medicine = DB::transaction(function () use ($validated) {
            $batchFields = [
                'lot_number' => trim((string) ($validated['lot_number'] ?? '')) ?: ('INIT-' . today()->format('Ymd')),
                'batch_date' => $validated['batch_date'] ?? today()->toDateString(),
                'received_at' => $validated['batch_date'] ?? today()->toDateString(),
                'reference' => trim((string) ($validated['reference'] ?? '')) ?: null,
                'supplier' => trim((string) ($validated['supplier'] ?? '')) ?: null,
            ];
            $medicineData = collect($validated)->except(['lot_number', 'batch_date', 'reference', 'supplier'])->all();

            $medicine = Medicine::create([
                ...$medicineData,
                'added_by' => auth()->id(),
            ]);

            $initialBatch = MedicineBatch::create([
                'medicine_id' => $medicine->id,
                'lot_number' => $batchFields['lot_number'],
                'batch_date' => $batchFields['batch_date'],
                'received_at' => $batchFields['received_at'],
                'expiry_date' => $validated['expiry_date'] ?? null,
                'supplier' => $batchFields['supplier'],
                'reference' => $batchFields['reference'],
                'quantity' => (int) $medicine->quantity,
            ]);

            $this->recordMovement($medicine, $initialBatch, 'stock_in', (int) $medicine->quantity, $batchFields['reference'] ?: 'Initial stock');
            return $medicine;
        }, 3);

        return response()->json([
            'success' => true,
            'message' => 'Medicine added successfully.',
            'data' => $medicine->fresh()
        ], 201);
    }

    public function show($id)
    {
        /** @var Medicine $medicine */
        $medicine = Medicine::findOrFail($id);
        return response()->json(['success' => true, 'data' => $medicine]);
    }

    public function batches($id)
    {
        Medicine::findOrFail($id);
        return response()->json(['success' => true, 'data' => MedicineBatch::where('medicine_id', $id)
            ->orderByRaw('CASE WHEN expiry_date IS NULL THEN 0 ELSE 1 END')
            ->orderBy('expiry_date')->get()]);
    }

    /*
     * The stock history of one medicine, newest first. Every line carries the signed change and the
     * stock before and after it. They are worked out from the current stock, walking back through the
     * movements (every change to a medicine's stock is a movement), so they always add up to what is on
     * the shelf now. The balances are computed over the whole history; the filters below only choose
     * which lines to show.
     *   from, to  – dates (inclusive, Asia/Manila)
     *   type      – stock_in, dispensed, wasted, expired or adjustment
     *   per_page  – lines per page (default 50, at most 100); all=1 returns every line, for export
     */
    public function movements(Request $request, $id)
    {
        /** @var Medicine $medicine */
        $medicine = Medicine::findOrFail($id);
        $request->validate([
            'from' => 'nullable|date',
            'to' => 'nullable|date',
            'type' => 'nullable|string|in:stock_in,dispensed,wasted,expired,adjustment',
            'per_page' => 'nullable|integer|min:1|max:100',
            'page' => 'nullable|integer|min:1',
        ]);

        // Compute exact running balances using lightweight ledger columns first,
        // then hydrate full models + 4 relations ONLY for the requested page.
        $running = (int) $medicine->quantity;
        $ledger = MedicineStockMovement::where('medicine_id', $id)
            ->orderByDesc('created_at')->orderByDesc('id')
            ->get(['id', 'movement_type', 'quantity', 'created_at'])
            ->map(function ($row) use (&$running) {
                $change = $row->movement_type === 'stock_in' ? (int) $row->quantity : -(int) $row->quantity;
                $after = $running;
                $before = $running - $change;
                $running = $before;

                return [
                    'id' => $row->id,
                    'movement_type' => $row->movement_type,
                    'day' => $row->created_at->copy()->timezone('Asia/Manila')->toDateString(),
                    'quantity_change' => $change,
                    'stock_after' => $after,
                    'stock_before' => $before,
                ];
            });

        $from = $request->filled('from') ? Carbon::parse($request->from)->toDateString() : null;
        $to = $request->filled('to') ? Carbon::parse($request->to)->toDateString() : null;
        $filtered = $ledger
            ->when($request->filled('type'), fn ($list) => $list->where('movement_type', $request->type))
            ->when($from, fn ($list) => $list->filter(fn ($entry) => $entry['day'] >= $from))
            ->when($to, fn ($list) => $list->filter(fn ($entry) => $entry['day'] <= $to))
            ->values();

        $everything = $request->boolean('all');
        $perPage = $everything ? max(1, min($filtered->count(), 5000)) : (int) $request->input('per_page', 50);
        $page = $everything ? 1 : max(1, (int) $request->input('page', 1));
        $pageEntries = $filtered->forPage($page, $perPage)->values();

        $pageIds = $pageEntries->pluck('id')->all();
        $hydrated = $pageIds
            ? MedicineStockMovement::with(['batch', 'performer:id,first_name,last_name', 'student:id,student_id,first_name,last_name', 'faculty:id,full_name,course'])
                ->whereIn('id', $pageIds)
                ->get()
                ->keyBy('id')
            : collect();

        $pageModels = $pageEntries->map(function ($entry) use ($hydrated) {
            $movement = $hydrated->get($entry['id']);
            if (!$movement) {
                return null;
            }
            $movement->quantity_change = $entry['quantity_change'];
            $movement->stock_after = $entry['stock_after'];
            $movement->stock_before = $entry['stock_before'];

            return $movement;
        })->filter()->values();

        $paginator = new LengthAwarePaginator($pageModels, $filtered->count(), $perPage, $page, ['path' => $request->url()]);

        return response()->json(['success' => true, 'data' => $paginator]);
    }

    public function receiveBatch(Request $request, $id)
    {
        $data = $request->validate([
            'lot_number' => 'required|string|max:100',
            'batch_date' => 'nullable|date',
            'quantity' => 'required|integer|min:1',
            'expiry_date' => TimeGuard::nursePortalBypassed() ? 'nullable|date' : 'nullable|date|after_or_equal:today',
            'received_at' => 'nullable|date',
            'supplier' => 'nullable|string|max:150',
            'reference' => 'nullable|string|max:150',
        ]);
        TextRules::check($data, array_fill_keys(['lot_number', 'supplier', 'reference'], TextRules::TEXT));

        return DB::transaction(function () use ($data, $id) {
            /** @var Medicine $medicine */
            $medicine = Medicine::lockForUpdate()->findOrFail($id);

            $existing = MedicineBatch::where('medicine_id', $medicine->id)
                ->where('lot_number', $data['lot_number'])
                ->lockForUpdate()
                ->first();

            if ($existing instanceof MedicineBatch) {
                abort_if(
                    ! TimeGuard::nursePortalBypassed() && $existing->expiry_date && $existing->expiry_date->isBefore(today()),
                    422,
                    'This batch has already expired and cannot be updated or restocked.'
                );
                // Preserve existing expiration date; only increment quantity and record batch_date/reference if not already set.
                $updates = [];
                if (! empty($data['batch_date']) && ! $existing->batch_date) {
                    $updates['batch_date'] = $data['batch_date'];
                }
                if (! empty($data['reference'])) {
                    $updates['reference'] = $data['reference'];
                }
                if ($updates !== []) {
                    $existing->update($updates);
                }
                $existing->increment('quantity', $data['quantity']);
                $batch = $existing;
            } else {
                $batch = MedicineBatch::create(array_merge($data, [
                    'medicine_id' => $medicine->id,
                    'batch_date' => $data['batch_date'] ?? ($data['received_at'] ?? today()->toDateString()),
                ]));
            }

            $medicine->increment('quantity', $data['quantity']);
            $this->recordMovement($medicine, $batch, 'stock_in', $data['quantity'], $data['reference'] ?? null);
            $this->notifyIfLowStock($medicine->fresh());
            return response()->json(['success' => true, 'data' => $batch->fresh()], 201);
        }, 3);
    }

    /**
     * One-click write-off for an expired medicine batch: zeros its remaining stock,
     * deducts it from the medicine total, and records an 'expired' movement + audit log.
     */
    public function writeOffExpiredBatch(Request $request, $id, $batchId)
    {
        return DB::transaction(function () use ($id, $batchId) {
            /** @var Medicine $medicine */
            $medicine = Medicine::lockForUpdate()->findOrFail($id);
            /** @var MedicineBatch $batch */
            $batch = MedicineBatch::where('medicine_id', $medicine->id)->lockForUpdate()->findOrFail($batchId);

            abort_if($batch->quantity <= 0, 422, 'This batch has no remaining stock to write off.');
            abort_if(
                ! TimeGuard::nursePortalBypassed() && (! $batch->expiry_date || ! $batch->expiry_date->isBefore(today())),
                422,
                'Only expired batches can be written off using this action.'
            );

            $qty = (int) $batch->quantity;
            $batch->update(['quantity' => 0]);
            $medicine->update(['quantity' => max(0, (int) $medicine->quantity - $qty)]);

            $reason = "Expired batch written off (Lot {$batch->lot_number})";
            $this->recordMovement($medicine, $batch, 'expired', $qty, $reason);

            \App\Models\AuditLog::create([
                'user_id' => auth()->id(),
                'action' => 'medicine_batch_written_off',
                'description' => "Wrote off {$qty} expired {$medicine->unit} of {$medicine->name} (Lot {$batch->lot_number}).",
                'ip_address' => request()->ip(),
            ]);

            $this->notifyIfLowStock($medicine->fresh());

            return response()->json([
                'success' => true,
                'message' => "Wrote off {$qty} expired {$medicine->unit} from Lot {$batch->lot_number}.",
                'data' => $batch->fresh(),
            ]);
        }, 3);
    }

    public function moveStock(Request $request, $id)
    {
        $data = $request->validate([
            'movement_type' => 'required|string|in:dispensed,wasted,expired,adjustment',
            'quantity' => 'required|integer|min:1',
            'batch_id' => 'bail|nullable|uuid|exists:medicine_batches,id',
            'reason' => 'required|string|max:500',
            'student_id' => 'required_if:movement_type,dispensed|nullable|string|exists:users,student_id',
        ]);

        // The Developer tools demo patient never takes real clinic stock.
        abort_if(\App\Support\DemoQueue::isDemoStudentId($data['student_id'] ?? null), 422, 'Demo patient: medicine is not dispensed from clinic stock.');

        return DB::transaction(function () use ($data, $id) {
            /** @var Medicine $medicine */
            $medicine = Medicine::lockForUpdate()->findOrFail($id);
            $student = null;
            if (!empty($data['student_id'])) {
                $student = User::where('student_id', $data['student_id'])
                    ->where('role', 'student')
                    ->first();
                abort_unless($student !== null, 422, 'Student ID does not match a student account.');
            }
            abort_if($medicine->quantity < $data['quantity'], 422, 'Insufficient medicine stock.');

            if (!empty($data['batch_id'])) {
                // The nurse picked a specific batch (for example to write off an expired lot).
                $batch = MedicineBatch::where('medicine_id', $medicine->id)->lockForUpdate()->findOrFail($data['batch_id']);
                abort_if($batch->quantity < $data['quantity'], 422, 'Insufficient batch stock.');
                abort_if(
                    $data['movement_type'] === 'dispensed' && $batch->expiry_date && $batch->expiry_date->isBefore(today()),
                    422,
                    'This batch has expired and cannot be dispensed.'
                );
                $batch->decrement('quantity', $data['quantity']);
                $this->recordMovement($medicine, $batch, $data['movement_type'], $data['quantity'], $data['reason'], $student);
                $allocations = [$this->allocation($batch, $data['quantity'])];
            } else {
                $allocations = $this->releaseFirstExpiryFirst($medicine, $data, $student);
            }

            $medicine->decrement('quantity', $data['quantity']);
            $this->notifyIfLowStock($medicine->fresh());
            return response()->json(['success' => true, 'data' => $medicine->fresh(), 'allocations' => $allocations]);
        }, 3);
    }

    /*
     * Stock going out without a chosen batch is taken first-expiry, first-out:
     * batches with the earliest expiry date go first, batches without a date
     * after them, and stock that was never entered as a batch last. Expired
     * batches are never dispensed to a patient (they can still be written off).
     * One movement is recorded per batch used, so batch balances stay true.
     */
    private function releaseFirstExpiryFirst(Medicine $medicine, array $data, ?User $student): array
    {
        $quantity = (int) $data['quantity'];
        $dispensing = $data['movement_type'] === 'dispensed';

        $allBatches = MedicineBatch::where('medicine_id', $medicine->id)->lockForUpdate()->get();
        $usable = $allBatches
            ->filter(fn ($batch) => $batch->quantity > 0)
            ->filter(fn ($batch) => !$dispensing || !$batch->expiry_date || !$batch->expiry_date->isBefore(today()))
            ->sortBy(fn ($batch) => [
                $batch->expiry_date ? 0 : 1,
                $batch->expiry_date ? $batch->expiry_date->toDateString() : '',
                $batch->received_at ? $batch->received_at->toDateString() : '',
                (string) $batch->created_at,
            ])
            ->values();

        $unbatched = max(0, $medicine->quantity - (int) $allBatches->sum('quantity'));
        if ($dispensing && $medicine->expiry_date && $medicine->expiry_date->isBefore(today())) {
            $unbatched = 0;
        }

        abort_if(
            $dispensing && $quantity > (int) $usable->sum('quantity') + $unbatched,
            422,
            'Not enough unexpired stock. Expired stock cannot be dispensed; record it as expired instead.'
        );

        $allocations = [];
        $remaining = $quantity;
        foreach ($usable as $batch) {
            if ($remaining === 0) {
                break;
            }
            $take = min($remaining, $batch->quantity);
            $batch->decrement('quantity', $take);
            $this->recordMovement($medicine, $batch, $data['movement_type'], $take, $data['reason'], $student, $data['faculty_member_id'] ?? null);
            $allocations[] = $this->allocation($batch, $take);
            $remaining -= $take;
        }

        if ($remaining > 0) {
            $this->recordMovement($medicine, null, $data['movement_type'], $remaining, $data['reason'], $student, $data['faculty_member_id'] ?? null);
            $allocations[] = ['batch_id' => null, 'lot_number' => null, 'expiry_date' => null, 'quantity' => $remaining];
        }

        return $allocations;
    }

    private function allocation(MedicineBatch $batch, int $quantity): array
    {
        return [
            'batch_id' => $batch->id,
            'lot_number' => $batch->lot_number,
            'expiry_date' => $batch->expiry_date ? $batch->expiry_date->toDateString() : null,
            'quantity' => $quantity,
        ];
    }

    private function recordMovement(Medicine $medicine, $batch, $type, $quantity, $reason = null, ?User $student = null, ?string $facultyId = null)
    {
        $line = [
            'medicine_id' => $medicine->id,
            'medicine_batch_id' => $batch ? $batch->id : null,
            'movement_type' => $type,
            'quantity' => $quantity,
            'reason' => $reason,
            'performed_by' => auth()->id(),
            'student_user_id' => $student ? $student->id : null,
        ];
        // Only set when the stock went to a faculty member, so every other movement is written exactly as before.
        if ($facultyId) {
            $line['faculty_member_id'] = $facultyId;
        }
        return MedicineStockMovement::create($line);
    }

    /*
     * Give stock to a faculty member: the same first-expiry, first-out release and the same movements as
     * dispensing to a student, with the faculty member recorded on each movement. Used by the Faculty page.
     * Returns the medicine as it is after the release, and which batches the stock came from.
     */
    public function dispenseToFaculty(string $medicineId, int $quantity, string $reason, string $facultyId): array
    {
        return DB::transaction(function () use ($medicineId, $quantity, $reason, $facultyId) {
            $medicine = Medicine::lockForUpdate()->findOrFail($medicineId);
            abort_if($medicine->quantity < $quantity, 422, "Only {$medicine->quantity} {$medicine->unit} in stock.");
            $allocations = $this->releaseFirstExpiryFirst($medicine, [
                'movement_type' => 'dispensed', 'quantity' => $quantity, 'reason' => $reason, 'faculty_member_id' => $facultyId,
            ], null);
            $medicine->decrement('quantity', $quantity);
            $this->notifyIfLowStock($medicine->fresh());
            return [$medicine->fresh(), $allocations];
        }, 3);
    }

    private function notifyIfLowStock(Medicine $medicine)
    {
        if ($medicine->quantity === 0) {
            foreach (User::where('role', 'nurse')->get(['id']) as $nurse) {
                Notification::create([
                    'user_id' => $nurse->id,
                    'type' => 'medicine_out_of_stock',
                    'title' => 'Medicine Out of Stock',
                    'message' => $medicine->name . ' is out of stock.',
                    'data' => ['medicine_id' => $medicine->id, 'quantity' => 0],
                ]);
            }
            return;
        }

        if ($medicine->quantity > $medicine->minimum_stock) {
            return;
        }
        foreach (User::where('role', 'nurse')->get(['id']) as $nurse) {
            Notification::create([
                'user_id' => $nurse->id,
                'type' => 'medicine_low_stock',
                'title' => 'Low Medicine Stock',
                'message' => $medicine->name . ' has reached its minimum stock level.',
                'data' => ['medicine_id' => $medicine->id, 'quantity' => $medicine->quantity],
            ]);
        }
    }

    public function update(Request $request, $id)
    {
        /** @var Medicine $medicine */
        $medicine = Medicine::findOrFail($id);
        $effectiveExpiry = $medicine->effectiveExpiryDate();
        abort_if(
            ! TimeGuard::nursePortalBypassed() && $effectiveExpiry && $effectiveExpiry->isBefore(today()),
            422,
            'Expired medicines cannot be updated.'
        );

        $data = $request->validate([
            'name' => 'sometimes|string|max:255',
            'generic_name' => 'nullable|string|max:255',
            'manufacturer' => 'nullable|string|max:150',
            'category' => 'nullable|string|max:100',
            'minimum_stock' => 'nullable|integer|min:0',
            'unit' => 'nullable|string|max:50',
            'dosage' => 'nullable|string|max:100',
            'expiry_date' => TimeGuard::nursePortalBypassed() ? 'nullable|date' : 'nullable|date|after_or_equal:today',
            'description' => 'nullable|string|max:200',
        ]);
        TextRules::check($data, array_fill_keys(['name', 'generic_name', 'manufacturer', 'dosage', 'description'], TextRules::TEXT), $medicine);

        // Do not overwrite existing expiration date when batches already track stock expiration.
        if (array_key_exists('expiry_date', $data) && $medicine->batches()->where('quantity', '>', 0)->exists()) {
            unset($data['expiry_date']);
        }

        if (isset($data['name'])) {
            $this->ensureUniqueName($data['name'], $medicine->id);
        }

        $medicine->update($data);

        return response()->json([
            'success' => true,
            'message' => 'Medicine updated successfully.',
            'data' => $medicine->fresh()
        ]);
    }

    private function ensureUniqueName(string $name, ?string $ignoreId = null): void
    {
        $query = Medicine::whereRaw('LOWER(name) = ?', [strtolower(trim($name))]);
        if ($ignoreId) {
            $query->where('id', '!=', $ignoreId);
        }
        if ($query->exists()) {
            throw ValidationException::withMessages([
                'name' => 'A medicine with this name already exists.',
            ]);
        }
    }

    public function addStock(Request $request, $id)
    {
        $request->validate([
            'quantity' => 'required|integer|min:1',
            // Shown as the Reference / Reason of the restock line in the stock history (e.g. a delivery number).
            'reason' => 'nullable|string|max:500',
        ]);
        TextRules::check($request->only('reason'), ['reason' => TextRules::TEXT]);

        $medicine = DB::transaction(function () use ($request, $id) {
            /** @var Medicine $medicine */
            $medicine = Medicine::lockForUpdate()->findOrFail($id);
            $effectiveExpiry = $medicine->effectiveExpiryDate();
            abort_if(
                ! TimeGuard::nursePortalBypassed() && $effectiveExpiry && $effectiveExpiry->isBefore(today()),
                422,
                'Expired medicines cannot be restocked.'
            );
            $medicine->increment('quantity', $request->quantity);
            $this->recordMovement($medicine, null, 'stock_in', $request->quantity, trim((string) $request->reason) ?: 'Stock added (no batch)');
            return $medicine->fresh();
        }, 3);

        return response()->json([
            'success' => true,
            'message' => "Added {$request->quantity} units. New stock: {$medicine->quantity}.",
            'data' => $medicine->fresh()
        ]);
    }

    public function reduceStock(Request $request, $id)
    {
        $request->validate([
            'quantity' => 'required|integer|min:1',
        ]);

        $medicine = DB::transaction(function () use ($request, $id) {
            /** @var Medicine $medicine */
            $medicine = Medicine::lockForUpdate()->findOrFail($id);
            if ($medicine->quantity < $request->quantity) {
                abort(422, 'Insufficient stock.');
            }
            $medicine->decrement('quantity', $request->quantity);
            $this->recordMovement($medicine, null, 'adjustment', $request->quantity, 'Legacy stock reduction');
            $this->notifyIfLowStock($medicine->fresh());
            return $medicine->fresh();
        }, 3);

        return response()->json([
            'success' => true,
            'message' => "Removed {$request->quantity} units. Remaining stock: {$medicine->quantity}.",
            'data' => $medicine->fresh()
        ]);
    }

    public function destroy($id)
    {
        /** @var Medicine $medicine */
        $medicine = Medicine::findOrFail($id);
        $medicine->delete();

        return response()->json([
            'success' => true,
            'message' => 'Medicine deleted successfully.'
        ]);
    }

    public function stats()
    {
        $total = Medicine::count();
        $lowStock = Medicine::lowStock()->count();
        $expiringSoon = Medicine::expiringSoon()->count();
        $expired = Medicine::expired()->count();
        $totalQuantity = Medicine::sum('quantity');

        return response()->json([
            'success' => true,
            'data' => [
                'total_medicines' => $total,
                'low_stock' => $lowStock,
                'expiring_soon' => $expiringSoon,
                'expired' => $expired,
                'total_quantity' => $totalQuantity,
            ]
        ]);
    }

    public function categories()
    {
        $categories = Medicine::whereNotNull('category')
            ->distinct()
            ->pluck('category');

        return response()->json(['success' => true, 'data' => $categories]);
    }

    /**
     * Unified clinic dispensing history across students and faculty.
     * Supports recipient_type: all | student | faculty, search, from/to dates, and pagination.
     */
    public function dispensingHistory(Request $request)
    {
        $validated = $request->validate([
            'recipient_type' => 'nullable|string|in:all,student,faculty',
            'search' => 'nullable|string|max:150',
            'from' => 'nullable|date',
            'to' => 'nullable|date',
            'per_page' => 'nullable|integer|min:1|max:500',
            'export' => 'nullable|boolean',
        ]);

        $recipientType = $validated['recipient_type'] ?? 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $isExport = !empty($validated['export']);
        $perPage = $isExport ? 500 : min(max((int) ($validated['per_page'] ?? 10), 1), 100);

        $baseQuery = MedicineStockMovement::query()
            ->where('movement_type', 'dispensed');

        if (!empty($validated['from'])) {
            $fromUtc = Carbon::parse($validated['from'], 'Asia/Manila')->startOfDay()->utc();
            $baseQuery->where('created_at', '>=', $fromUtc);
        }
        if (!empty($validated['to'])) {
            $toUtc = Carbon::parse($validated['to'], 'Asia/Manila')->endOfDay()->utc();
            $baseQuery->where('created_at', '<=', $toUtc);
        }

        if ($search !== '') {
            $term = '%' . $search . '%';
            $baseQuery->where(function ($q) use ($term) {
                $like = DatabaseSearch::like($q);
                $q->where('reason', $like, $term)
                    ->orWhereHas('medicine', fn ($m) => $m->withTrashed()->where('name', $like, $term))
                    ->orWhereHas('student', function ($s) use ($term, $like) {
                        $s->withTrashed()->where(function ($sq) use ($term, $like) {
                            $sq->where('first_name', $like, $term)
                                ->orWhere('last_name', $like, $term)
                                ->orWhere('student_id', $like, $term);
                        });
                    })
                    ->orWhereHas('faculty', fn ($f) => $f->withTrashed()->where('full_name', $like, $term));
            });
        }

        // Per-medicine overall summary across the active date/search scope.
        $summaryRows = (clone $baseQuery)
            ->selectRaw('medicine_id,
                SUM(CASE WHEN faculty_member_id IS NULL THEN 1 ELSE 0 END) as student_releases,
                COALESCE(SUM(CASE WHEN faculty_member_id IS NULL THEN ABS(quantity) ELSE 0 END), 0) as student_units,
                SUM(CASE WHEN faculty_member_id IS NOT NULL THEN 1 ELSE 0 END) as faculty_releases,
                COALESCE(SUM(CASE WHEN faculty_member_id IS NOT NULL THEN ABS(quantity) ELSE 0 END), 0) as faculty_units,
                COUNT(*) as total_releases,
                COALESCE(SUM(ABS(quantity)), 0) as total_units')
            ->groupBy('medicine_id')
            ->orderByDesc('total_units')
            ->get();

        // Derive totals from the grouped summary instead of 4 extra table scans.
        $studentReleases = (int) $summaryRows->sum('student_releases');
        $studentUnits = (int) $summaryRows->sum('student_units');
        $facultyReleases = (int) $summaryRows->sum('faculty_releases');
        $facultyUnits = (int) $summaryRows->sum('faculty_units');

        $summaryMedicineIds = $summaryRows->pluck('medicine_id')->filter()->unique()->all();
        $summaryMedicines = $summaryMedicineIds
            ? Medicine::withTrashed()->whereIn('id', $summaryMedicineIds)->get(['id', 'name', 'unit'])->keyBy('id')
            : collect();

        $medicineSummary = $summaryRows->map(function ($row) use ($summaryMedicines) {
            $med = $summaryMedicines->get($row->medicine_id);
            return [
                'medicine_id' => $row->medicine_id,
                'medicine_name' => $med?->name ?: 'Unknown Medicine',
                'unit' => $med?->unit ?: 'unit',
                'student_releases' => (int) $row->student_releases,
                'student_units' => (int) $row->student_units,
                'faculty_releases' => (int) $row->faculty_releases,
                'faculty_units' => (int) $row->faculty_units,
                'total_releases' => (int) $row->total_releases,
                'total_units' => (int) $row->total_units,
            ];
        })->values();

        $filteredQuery = clone $baseQuery;
        if ($recipientType === 'student') {
            $filteredQuery->whereNull('faculty_member_id');
        } elseif ($recipientType === 'faculty') {
            $filteredQuery->whereNotNull('faculty_member_id');
        }

        $page = $filteredQuery
            ->with([
                'medicine' => fn ($q) => $q->withTrashed()->select(['id', 'name', 'unit']),
                'student' => fn ($q) => $q->withTrashed()->select(['id', 'first_name', 'last_name', 'student_id', 'course']),
                'faculty:id,full_name,course,department',
                'performer:id,first_name,last_name',
                'batch:id,lot_number',
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        $page->getCollection()->transform(function (MedicineStockMovement $row) {
            $isFaculty = $row->faculty_member_id !== null;
            $recipientName = $isFaculty
                ? ($row->faculty?->full_name ?: 'Faculty Member')
                : (trim(($row->student?->first_name ?? '') . ' ' . ($row->student?->last_name ?? '')) ?: 'Student');
            $recipientMeta = $isFaculty
                ? ($row->faculty?->department ?: $row->faculty?->course ?: null)
                : ($row->student?->student_id ?: null);

            return [
                'id' => $row->id,
                'recipient_type' => $isFaculty ? 'faculty' : 'student',
                'recipient_name' => $recipientName,
                'recipient_meta' => $recipientMeta,
                'medicine_id' => $row->medicine_id,
                'medicine_name' => $row->medicine?->name ?: 'Unknown Medicine',
                'unit' => $row->medicine?->unit ?: 'unit',
                'quantity' => abs((int) $row->quantity),
                'lot_number' => $row->batch?->lot_number,
                'reason' => $row->reason,
                'dispensed_by' => $row->performer
                    ? trim($row->performer->first_name . ' ' . $row->performer->last_name)
                    : 'Clinic Staff',
                'created_at' => $row->created_at?->toIso8601String(),
            ];
        });

        return response()->json([
            'success' => true,
            'data' => $page,
            'summary' => [
                'total_releases' => $studentReleases + $facultyReleases,
                'total_units' => $studentUnits + $facultyUnits,
                'student_releases' => $studentReleases,
                'student_units' => $studentUnits,
                'faculty_releases' => $facultyReleases,
                'faculty_units' => $facultyUnits,
            ],
            'medicine_summary' => $medicineSummary,
        ]);
    }
}
