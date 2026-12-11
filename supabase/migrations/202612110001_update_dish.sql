-- Use an explicit WHERE clause in the actual UPDATE, including the version
-- check, so the database's safe-update guard can validate the statement.
create function public.update_menu_dish(
  dish_id uuid, expected_updated_at timestamptz, changes jsonb
)
returns setof public.dishes
language sql
security invoker
set search_path = ''
as $$
  update public.dishes as dish
  set name = patch.name,
      category_id = patch.category_id,
      description = patch.description,
      price_kopecks = patch.price_kopecks,
      image_path = patch.image_path,
      sort_order = patch.sort_order,
      is_visible = patch.is_visible,
      archived_at = patch.archived_at
  from public.dishes as original
  cross join lateral pg_catalog.jsonb_populate_record(original, changes) as patch
  where dish.id = dish_id
    and original.id = dish.id
    and dish.updated_at = expected_updated_at
    and original.updated_at = expected_updated_at
  returning dish.*;
$$;

revoke all on function public.update_menu_dish(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.update_menu_dish(uuid, timestamptz, jsonb) to authenticated;
