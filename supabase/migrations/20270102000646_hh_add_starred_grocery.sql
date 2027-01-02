-- Save the shopping row and its reusable template in one transaction.
-- Existing household membership, transfer restrictions and column grants still apply.
create function public.hh_add_starred_grocery(
  hid uuid, item_id uuid, item_title text, item_category text,
  quantity numeric, unit text, store text, picked_up boolean
) returns table (
  id uuid, title text, done boolean, reminder_version integer, category text,
  grocery_quantity numeric, grocery_unit text, grocery_store text
)
language plpgsql security invoker set search_path = '' as $$
begin
  return query
    insert into public.household_items as g
      (id, household_id, kind, person, title, category, grocery_quantity, grocery_unit, grocery_store, done)
    values (item_id, hid, 'grocery', 'Everyone', item_title, item_category, quantity, unit, store, picked_up)
    returning g.id, g.title, g.done, g.reminder_version, g.category,
              g.grocery_quantity, g.grocery_unit, g.grocery_store;

  -- Keep the category and spelling the household chose for an existing staple.
  insert into public.household_grocery_staples (household_id, title, category)
  values (hid, btrim(regexp_replace(item_title, '[[:space:]]+', ' ', 'g')), item_category)
  on conflict (household_id, title_key) do nothing;
end;
$$;
revoke all on function public.hh_add_starred_grocery(uuid,uuid,text,text,numeric,text,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.hh_add_starred_grocery(uuid,uuid,text,text,numeric,text,text,boolean) to authenticated;
