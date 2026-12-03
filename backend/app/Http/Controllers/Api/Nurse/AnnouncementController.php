<?php

namespace App\Http\Controllers\Api\Nurse;

use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Support\DatabaseSearch;
use App\Support\TextRules;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class AnnouncementController extends Controller
{
    public function index(Request $request)
    {
        $limit = max(1, min(50, (int) $request->input('limit', 20)));
        $query = $this->visible($request)->with('author:id,first_name,last_name');

        if ($request->filled('category') && strtolower((string) $request->category) !== 'all') {
            $query->where('category', $request->category);
        }

        if ($request->filled('search')) {
            $term = '%' . trim((string) $request->search) . '%';
            $query->where(function ($q) use ($term) {
                $like = DatabaseSearch::like($q);
                $q->where('title', $like, $term)
                    ->orWhere('content', $like, $term)
                    ->orWhere('category', $like, $term);
            });
        }

        $announcements = $query->orderBy('created_at', 'desc')->paginate($limit);

        return response()->json(['success' => true, 'data' => $announcements]);
    }

    private function visible(Request $request)
    {
        $query = Announcement::query();
        if ($request->is('api/nurse/*')) return $query;
        return $query->where('is_published', true)
            ->whereIn('target_audience', ['all', 'students'])
            ->where(function ($q) { $q->whereNull('published_at')->orWhere('published_at', '<=', now()); });
    }

    public function store(Request $request)
    {
        $request->validate([
            'title' => 'required|string|max:255',
            'content' => 'required|string',
            'category' => 'nullable|string|max:50',
        ]);
        TextRules::check($request->only('title', 'content'), ['title' => TextRules::TEXT, 'content' => TextRules::TEXT]);

        $announcement = new Announcement();
        $announcement->title = $request->title;
        $announcement->content = $request->content;
        $announcement->category = $request->category;
        $announcement->target_audience = 'students';
        $announcement->created_by = Auth::id();
        $announcement->published_at = now();
        $announcement->save();

        return response()->json([
            'success' => true,
            'data' => $announcement->fresh()->load('author:id,first_name,last_name'),
            'message' => 'Announcement created'
        ], 201);
    }

    public function show(Request $request, $id)
    {
        $announcement = $this->visible($request)->with('author:id,first_name,last_name')->findOrFail($id);
        return response()->json(['success' => true, 'data' => $announcement]);
    }

    public function update(Request $request, $id)
    {
        $announcement = Announcement::findOrFail($id);
        $data = $request->validate(['title' => 'sometimes|required|string|max:255', 'content' => 'sometimes|required|string', 'category' => 'nullable|string|max:50', 'is_published' => 'sometimes|boolean']);
        TextRules::check($data, ['title' => TextRules::TEXT, 'content' => TextRules::TEXT], $announcement);
        $announcement->update($data);
        $announcement->target_audience = 'students';
        $announcement->save();
        return response()->json(['success' => true, 'data' => $announcement->fresh(), 'message' => 'Announcement updated']);
    }

    public function destroy($id)
    {
        Announcement::findOrFail($id)->delete();
        return response()->json(['success' => true, 'message' => 'Announcement deleted']);
    }
}
