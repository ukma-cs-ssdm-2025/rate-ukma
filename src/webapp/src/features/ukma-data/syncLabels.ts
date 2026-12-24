import type {
	SyncChangeGroupEnum as Group,
	SyncChangeStateEnum as State,
	SyncRunStatusEnum as RunStatus,
	SyncSourceEnum as Source,
	SyncSummaryAnswers,
} from "@/lib/api/generated";

export const PAGE_SIZE = 20;
export const LIST_PAGE_SIZE = 50;

export const SOURCE_LABELS = {
	catalog: "Каталог",
	teachers: "Викладачі",
	enrollments: "Записи на курси",
} satisfies Record<Source, string>;

export const GROUP_LABELS = {
	link: "Зв'язки",
	new: "Нові записи",
	change: "Зміни полів",
	mapping: "Питання",
	removed: "Зникли з САЗ",
} satisfies Record<Group, string>;

export const STATE_LABELS = {
	proposed: "Чекає",
	applied: "Застосовано",
	rejected: "Відхилено",
	superseded: "Уже неактуальна",
	reverted: "Відкочено",
} satisfies Record<State, string>;

export const RUN_STATUS_LABELS = {
	running: "Виконується",
	succeeded: "Успішно",
	failed: "Помилка",
} satisfies Record<RunStatus, string>;

export const ANSWER_LABELS = {
	merge: "об'єднати",
	keep_apart: "лишити окремо",
	keep: "лишити як є",
	place: "прикріпити",
	move: "перенести",
	relink: "переприв'язати",
} satisfies Record<keyof SyncSummaryAnswers, string>;

const SYNC_KINDS = [
	"new_faculty",
	"link_faculty",
	"change_faculty",
	"new_department",
	"link_department",
	"change_department",
	"new_course",
	"link_course",
	"change_course",
	"new_offering",
	"link_offering",
	"change_offering",
	"change_specialities",
	"teacher_created",
	"teacher_link_added",
	"teacher_link_removed",
	"relink_course",
	"place_offering",
	"move_offering",
	"merge_courses",
	"removed_course",
	"removed_offering",
	"cancelled_offering",
	"link_student",
	"new_student",
	"new_enrollment",
	"change_enrollment",
	"dropped_enrollment",
] as const;

export type SyncKind = (typeof SYNC_KINDS)[number];

export const KIND_LABELS = {
	new_faculty: "Новий факультет",
	link_faculty: "Зв'язок факультету",
	change_faculty: "Зміна факультету",
	new_department: "Нова кафедра",
	link_department: "Зв'язок кафедри",
	change_department: "Зміна кафедри",
	new_course: "Нова дисципліна",
	link_course: "Зв'язок дисципліни",
	change_course: "Зміна дисципліни",
	new_offering: "Новий семестр дисципліни",
	link_offering: "Зв'язок семестру",
	change_offering: "Зміна семестру",
	change_specialities: "Спеціальність, якої немає в САЗ",
	teacher_created: "Новий викладач",
	teacher_link_added: "Доданий викладач",
	teacher_link_removed: "Прибраний викладач",
	relink_course: "Переприв'язка дисципліни",
	place_offering: "Семестр без дисципліни",
	move_offering: "Перенесення семестру",
	merge_courses: "Об'єднання дисциплін",
	removed_course: "Дисципліна зникла з САЗ",
	removed_offering: "Семестр зник з САЗ",
	cancelled_offering: "Курс не відбувся або зник з САЗ",
	link_student: "Зв'язок студента",
	new_student: "Новий студент",
	new_enrollment: "Новий запис на курс",
	change_enrollment: "Зміна запису на курс",
	dropped_enrollment: "Студент виписався з курсу",
} satisfies Record<SyncKind, string>;

export const KIND_TAB_LABELS = {
	new_faculty: "Факультети",
	link_faculty: "Факультети",
	change_faculty: "Факультети",
	new_department: "Кафедри",
	link_department: "Кафедри",
	change_department: "Кафедри",
	new_course: "Дисципліни",
	link_course: "Дисципліни",
	change_course: "Дисципліни",
	new_offering: "Семестри дисциплін",
	link_offering: "Семестри дисциплін",
	change_offering: "Семестри дисциплін",
	change_specialities: "Спеціальності",
	teacher_created: "Нові викладачі",
	teacher_link_added: "Додані викладачі",
	teacher_link_removed: "Прибрані викладачі",
	relink_course: "Переприв'язки",
	place_offering: "Семестри без дисципліни",
	move_offering: "Перенесення",
	merge_courses: "Об'єднання",
	removed_course: "Дисципліни",
	removed_offering: "Семестри дисциплін",
	cancelled_offering: "Не відбулися або зникли",
	link_student: "Студенти",
	new_student: "Нові студенти",
	new_enrollment: "Записи на курси",
	change_enrollment: "Записи на курси",
	dropped_enrollment: "Зняті записи",
} satisfies Record<SyncKind, string>;

export const SKIP_REASONS = [
	"no_term",
	"zero_credits",
	"credits_out_of_range",
	"title_too_long",
	"bad_saz_code",
	"no_department",
	"unknown_programme",
	"identity_collision",
	"ambiguous_student",
	"student_claimed",
	"student_without_email",
	"unknown_speciality",
	"bad_name",
	"site_student_without_email",
	"may_be_site_student",
	"not_held_offering",
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];

export const SKIP_REASON_LABELS = {
	no_term: "Немає семестру",
	zero_credits: "Нуль кредитів",
	credits_out_of_range: "Кредити поза межами",
	title_too_long: "Задовга назва",
	bad_saz_code: "Некоректний код САЗ",
	no_department: "Немає кафедри",
	unknown_programme: "Невідома програма",
	identity_collision: "Дві дисципліни з однаковою назвою й кафедрою",
	ambiguous_student: "Кілька студентів з тією самою поштою й іменем",
	student_claimed: "На одного студента претендують два записи САЗ",
	student_without_email: "У САЗ немає пошти чи імені студента",
	unknown_speciality: "Невідома спеціальність",
	bad_name: "Неповне ім'я студента",
	site_student_without_email: "Студент на сайті без пошти: запис не знімається",
	may_be_site_student: "Може бути студентом сайту без пошти: не створюється",
	not_held_offering: "Курс не відбувся або зник з САЗ: записи не змінюються",
} satisfies Record<SkipReason, string>;

export const FAILED_RUN_REASONS = [
	"short_read",
	"stalled_read",
	"forbidden",
	"mass_drop",
] as const;

export type FailedRunReason = (typeof FAILED_RUN_REASONS)[number];

export const FAILED_RUN_LABELS = {
	short_read: "UKMA Data віддала неповні дані",
	stalled_read: "UKMA Data перестала відповідати під час читання",
	forbidden: "Ключ доступу до UKMA Data не має потрібного права",
	mass_drop: "Запуск зняв би понад п'яту частину записів на курси",
} satisfies Record<FailedRunReason, string>;

export const FIELD_LABELS = new Map<string, string>([
	["name", "Назва"],
	["title", "Назва"],
	["email", "Пошта"],
	["last_name", "Прізвище"],
	["first_name", "Ім'я"],
	["middle_name", "По батькові"],
	["patronymic", "По батькові"],
	["speciality", "Спеціальність"],
	["student", "Студент (дані САЗ)"],
	["offering_id", "Семестр дисципліни"],
	["program_start_academic_year_start", "Рік вступу"],
	["saz_code", "Код САЗ"],
	["semester", "Семестр"],
	["exam_type", "Форма контролю"],
	["study_year", "Рік навчання"],
	["max_students", "Максимум студентів"],
	["max_groups", "Максимум груп"],
	["group_size_min", "Мінімум у групі"],
	["group_size_max", "Максимум у групі"],
	["terms", "Семестри"],
	["specialities", "Спеціальності"],
	["specialities_added", "Додані спеціальності"],
	["ukma_data_id", "Ідентифікатор у даних САЗ"],
	["majority_share", "Частка збігу"],
	["faculty_ukma_id", "Факультет (дані САЗ)"],
	["department_ukma_id", "Кафедра (дані САЗ)"],
	["department", "Кафедра"],
	["education_level", "Рівень освіти"],
	["status", "Стан"],
	["description", "Опис"],
	["level", "Рівень"],
	["credits", "Кредити"],
	["weekly_hours", "Годин на тиждень"],
	["lecture_count", "Лекцій"],
	["practice_count", "Практичних"],
	["practice_type", "Тип практичних"],
	["candidates", "Кандидати"],
	["course_id", "Дисципліна"],
	["course_ukma_id", "Дисципліна (дані САЗ)"],
	["merge_source", "Джерело об'єднання"],
	["courses", "Дисципліни"],
	["from_course", "З дисципліни"],
	["to_course_id", "До дисципліни"],
	["to_course_ukma_id", "До дисципліни (дані САЗ)"],
	["teacher_email", "Пошта викладача"],
	["role", "Роль"],
	["instructor_id", "Викладач"],
	["links", "Зв'язки"],
	["removed_at", "Зникли з САЗ"],
	["attended", "Записані студенти"],
	["dropped", "Зняті записи"],
]);
