<?php

namespace App\Http\Controllers\Api\Nurse;

use App\Http\Controllers\Controller;
use App\Models\AcademicPeriod;
use App\Models\Course;
use App\Models\CourseSection;
use App\Models\StudentEnrollment;
use App\Models\StudentProfile;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CourseManagementController extends Controller
{
    // Same columns as the course_section_assignment_unique index.
    private const SECTION_KEY = ['academic_period_id', 'course_id', 'year_level', 'section_code'];
    private const DUPLICATE_SECTION = 'This section already exists for the selected course and year level.';
    private const FORMAT_MESSAGES = [
        'code.regex' => 'Course abbreviation can only contain letters and hyphens (no numbers, spaces or symbols).',
        'name.regex' => 'Course name can only contain letters and basic punctuation.',
        'section_code.regex' => 'Section code can only contain letters, numbers and hyphens, like 1-1.',
    ];

    public function periods()
    {
        return response()->json(['success' => true, 'data' => AcademicPeriod::with('sections.course')->orderByDesc('academic_year_start')->orderBy('semester')->get()]);
    }

    public function storePeriod(Request $request)
    {
        $data = $request->validate([
            'academic_year_start' => 'required|integer|min:2000|max:2100',
            'academic_year_end' => 'required|integer|gte:academic_year_start|max:2101',
            'semester' => 'required|string|max:30',
            'is_active' => 'sometimes|boolean',
        ]);
        return response()->json(['success' => true, 'data' => AcademicPeriod::create($data)->fresh()], 201);
    }

    public function updatePeriod(Request $request, $id)
    {
        $period = AcademicPeriod::findOrFail($id);
        $period->update($request->validate([
            'academic_year_start' => 'sometimes|integer|min:2000|max:2100',
            'academic_year_end' => 'sometimes|integer|gte:academic_year_start|max:2101',
            'semester' => 'sometimes|string|max:30',
            'is_active' => 'sometimes|boolean',
        ]));
        return response()->json(['success' => true, 'data' => $period->fresh()]);
    }

    public function courses()
    {
        return response()->json(['success' => true, 'data' => Course::withTrashed()->with('sections.academicPeriod')->orderBy('code')->get()]);
    }

    public function storeCourse(Request $request)
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:50', 'unique:courses,code', 'regex:/^[\pL-]+$/u'], 'name' => ['required', 'string', 'max:150', 'regex:/^[\pL\s.,\'\-\/&]+$/u'], 'is_active' => 'sometimes|boolean'], self::FORMAT_MESSAGES);
        return response()->json(['success' => true, 'data' => Course::create($data)->fresh()], 201);
    }

    public function updateCourse(Request $request, $id)
    {
        $course = Course::findOrFail($id);
        $data = $request->validate(['code' => ['sometimes', 'string', 'max:50', 'unique:courses,code,' . $course->id, 'regex:/^[\pL-]+$/u'], 'name' => ['sometimes', 'string', 'max:150', 'regex:/^[\pL\s.,\'\-\/&]+$/u'], 'is_active' => 'sometimes|boolean'], self::FORMAT_MESSAGES);
        return DB::transaction(function () use ($course, $data) {
            $oldCode = $course->code;
            $course->update($data);
            if (isset($data['code']) && $data['code'] !== $oldCode) {
                User::where('course', $oldCode)->update(['course' => $data['code']]);
                StudentProfile::where('course', $oldCode)->update(['course' => $data['code']]);
            }
            return response()->json(['success' => true, 'data' => $course->fresh()]);
        }, 3);
    }

    public function sections(Request $request)
    {
        $sections = CourseSection::with(['course', 'academicPeriod'])
            ->when($request->academic_period_id, function ($query) use ($request) { $query->where('academic_period_id', $request->academic_period_id); })
            ->when($request->course_id, function ($query) use ($request) { $query->where('course_id', $request->course_id); })
            ->orderBy('year_level')->orderBy('section_code')->get();
        return response()->json(['success' => true, 'data' => $sections]);
    }

    public function storeSection(Request $request)
    {
        $data = $request->validate([
            'academic_period_id' => 'bail|required|uuid|exists:academic_periods,id',
            'course_id' => 'bail|required|uuid|exists:courses,id',
            'year_level' => 'required|string|max:10',
            'section_code' => ['required', 'string', 'max:10', 'regex:/^[\pL\d-]+$/u'],
            'is_active' => 'sometimes|boolean',
        ], self::FORMAT_MESSAGES);
        // 409, not 422: the page replaces 422 messages with a generic one.
        abort_if(CourseSection::where(array_intersect_key($data, array_flip(self::SECTION_KEY)))->exists(), 409, self::DUPLICATE_SECTION);
        return response()->json(['success' => true, 'data' => CourseSection::create($data)->fresh()], 201);
    }

    public function updateSection(Request $request, $id)
    {
        $section = CourseSection::findOrFail($id);
        $data = $request->validate([
            'academic_period_id' => 'bail|sometimes|uuid|exists:academic_periods,id',
            'course_id' => 'bail|sometimes|uuid|exists:courses,id',
            'year_level' => 'sometimes|string|max:10',
            'section_code' => ['sometimes', 'string', 'max:10', 'regex:/^[\pL\d-]+$/u'],
            'is_active' => 'sometimes|boolean',
        ], self::FORMAT_MESSAGES);
        $key = array_merge($section->only(self::SECTION_KEY), array_intersect_key($data, array_flip(self::SECTION_KEY)));
        abort_if(CourseSection::where($key)->whereKeyNot($section->id)->exists(), 409, self::DUPLICATE_SECTION);
        $section->update($data);
        return response()->json(['success' => true, 'data' => $section->fresh()]);
    }

    // Deletes only records nothing depends on; anything in use is set to inactive instead.
    public function destroyPeriod($id)
    {
        $period = AcademicPeriod::findOrFail($id);
        abort_if($period->sections()->exists(), 422, 'This academic period still has sections. Delete them first, or set the period to inactive.');
        $period->delete();
        return response()->json(['success' => true]);
    }

    public function destroyCourse($id)
    {
        $course = Course::findOrFail($id);
        abort_if($course->sections()->exists(), 422, 'This course still has sections. Delete them first, or set the course to inactive.');
        abort_if(
            User::where('course', $course->code)->exists() || StudentProfile::where('course', $course->code)->exists(),
            422,
            'Students are registered under this course. Set it to inactive instead.'
        );
        // A soft-deleted code would block adding the same course again later.
        $course->forceDelete();
        return response()->json(['success' => true]);
    }

    public function destroySection($id)
    {
        $section = CourseSection::findOrFail($id);
        abort_if($section->enrollments()->exists(), 422, 'Students are enrolled in this section. Set it to inactive instead.');
        $section->delete();
        return response()->json(['success' => true]);
    }

    public function enroll(Request $request)
    {
        $data = $request->validate([
            'user_id' => 'bail|required|uuid|exists:users,id',
            'course_section_id' => 'bail|required|uuid|exists:course_sections,id',
            'status' => 'sometimes|string|in:enrolled,completed,withdrawn',
            'enrolled_at' => 'nullable|date',
        ]);
        abort_unless(User::where('id', $data['user_id'])->where('role', 'student')->exists(), 422, 'Only student accounts can be enrolled.');
        return response()->json(['success' => true, 'data' => StudentEnrollment::updateOrCreate(
            ['user_id' => $data['user_id'], 'course_section_id' => $data['course_section_id']],
            ['status' => $data['status'] ?? 'enrolled', 'enrolled_at' => $data['enrolled_at'] ?? today()]
        )], 201);
    }
}
