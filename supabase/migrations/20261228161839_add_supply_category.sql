alter table public.farm_supplies
  add column categoria text,
  add constraint farm_supplies_categoria_check check (categoria in ('impressao_3d', 'grafica_rapida', 'ambas'));
