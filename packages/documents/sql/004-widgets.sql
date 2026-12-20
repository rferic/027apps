-- Documents 1.3.0 (spec 2026-12-14 §6.2, §11.1): dashboard widgets.
--
-- `widget_metric` feeds the panel's "Renewals in window" card: documents due
-- in the next 60 days, documents in progress and already expired ones. The
-- panel is instance administration, so the counts cover the whole instance.
--
-- `widget_summary` feeds the app's "Next renewal" card for one user: the
-- closest upcoming expiry among the documents that user can see, with the
-- days left and the category label as its detail. Both return English keys
-- that the clients translate with the module's own locales; nothing here
-- promises reminders or mentions files.

create function widget_metric(uid uuid) returns jsonb
language sql
stable
as $$
  with counts as (
    select
      count(*) filter (
        where d.archived_at is null
          and d.expires_on is not null
          and d.expires_on >= current_date
          and d.expires_on <= current_date + 60
      ) as in_window,
      count(*) filter (
        where d.archived_at is null and d.state = 'in_progress'
      ) as in_progress,
      count(*) filter (
        where d.archived_at is null
          and d.expires_on is not null
          and d.expires_on < current_date
      ) as expired
    from module_documents.documents d
  )
  select jsonb_build_object(
    'value', in_window,
    'label', 'Renewals in window',
    'detail', 'In progress {in_progress} · Expired {expired}',
    'params', jsonb_build_object('in_progress', in_progress, 'expired', expired)
  )
  from counts;
$$;

create function widget_summary(uid uuid) returns jsonb
language sql
stable
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'value', d.expires_on - current_date,
        'label', 'Next renewal',
        'detail', c.label
      )
      from module_documents.documents d
      join module_documents.holders h on h.id = d.holder_id
      join module_documents.document_categories c on c.key = d.category_key
      where d.archived_at is null
        and d.expires_on is not null
        and d.expires_on >= current_date
        and (d.visibility = 'household' or h.user_id = uid)
      order by d.expires_on asc, d.id asc
      limit 1
    ),
    jsonb_build_object('value', 0, 'label', 'No expiry date')
  );
$$;
