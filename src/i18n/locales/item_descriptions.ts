// 物品描述只叙述外观、来历和用途，具体数值由详情栏读取装备与消耗品数据。
export type ItemDescriptionLocale = {
    'item.weapon_short_sword.desc': string
    'item.weapon_long_sword.desc': string
    'item.weapon_heavy_sword.desc': string
    'item.weapon_spear.desc': string
    'item.weapon_war_hammer.desc': string
    'item.weapon_dual_axe.desc': string
    'item.weapon_shield_small.desc': string
    'item.weapon_shield_medium.desc': string
    'item.weapon_shield_large.desc': string
    'item.weapon_longbow.desc': string
    'item.weapon_crossbow.desc': string
    'item.weapon_shotgun.desc': string
    'item.weapon_staff.desc': string
    'item.weapon_magic_wand.desc': string
    'item.weapon_throwing_axe.desc': string
    'item.weapon_grenade.desc': string
    'item.weapon_molotov.desc': string
    'item.weapon_throwing_dart.desc': string
    'item.weapon_wolf_claw_blade.desc': string
    'item.weapon_wolf_short_sword.desc': string
    'item.weapon_wolf_long_sword.desc': string
    'item.weapon_wyvern_wing_blade.desc': string
    'item.item_breath_fireball.desc': string
    'item.item_breath_lightning.desc': string
    'item.item_breath_laser.desc': string
    'item.armor_cloth_cap.desc': string
    'item.armor_iron_helmet.desc': string
    'item.armor_mage_hood.desc': string
    'item.armor_cloth_vest.desc': string
    'item.armor_iron_plate.desc': string
    'item.armor_leather_armor.desc': string
    'item.armor_mage_robe.desc': string
    'item.armor_scale_mail.desc': string
    'item.armor_cloth_bracers.desc': string
    'item.armor_iron_bracers.desc': string
    'item.armor_battle_bracers.desc': string
    'item.armor_mage_wraps.desc': string
    'item.armor_cloth_pants.desc': string
    'item.armor_iron_greaves.desc': string
    'item.armor_mage_leggings.desc': string
    'item.armor_swift_boots.desc': string
    'item.armor_wind_boots.desc': string
    'item.armor_leather_cap.desc': string
    'item.armor_leather_bracers.desc': string
    'item.armor_leather_legs.desc': string
    'item.armor_scale_helm.desc': string
    'item.armor_scale_bracers.desc': string
    'item.armor_scale_legs.desc': string
    'item.armor_stone_helm.desc': string
    'item.armor_stone_plate.desc': string
    'item.armor_stone_bracers.desc': string
    'item.armor_stone_legs.desc': string
    'item.limb_skeleton_head.desc': string
    'item.limb_skeleton_arms.desc': string
    'item.limb_skeleton_body.desc': string
    'item.limb_skeleton_legs.desc': string
    'item.limb_orc_head.desc': string
    'item.limb_orc_arms.desc': string
    'item.limb_orc_body.desc': string
    'item.limb_orc_legs.desc': string
    'item.limb_elf_head.desc': string
    'item.limb_elf_arms.desc': string
    'item.limb_elf_body.desc': string
    'item.limb_elf_legs.desc': string
    'item.armor_wolf_head_guard.desc': string
    'item.armor_wolf_hide.desc': string
    'item.armor_wolf_leg_wraps.desc': string
    'item.armor_wolf_claw_guard.desc': string
    'item.armor_wolf_bone_head.desc': string
    'item.armor_wolf_bone_torso.desc': string
    'item.armor_wolf_bone_legs.desc': string
    'item.armor_wolf_bone_claw.desc': string
    'item.armor_horse_head_armor.desc': string
    'item.armor_horse_barding.desc': string
    'item.armor_horse_hoof_shoes.desc': string
    'item.armor_horse_leg_guards.desc': string
    'item.armor_horse_leather_head.desc': string
    'item.armor_horse_leather_torso.desc': string
    'item.armor_horse_leather_legs.desc': string
    'item.armor_wyvern_head_crest.desc': string
    'item.armor_wyvern_scale_plate.desc': string
    'item.armor_wyvern_wing_guards.desc': string
    'item.armor_wyvern_tail_spikes.desc': string
    'item.armor_wyvern_leg_guards.desc': string
    'item.armor_wyvern_bone_head.desc': string
    'item.armor_wyvern_bone_tail.desc': string
    'item.armor_wyvern_bone_wing.desc': string
    'item.armor_wyvern_bone_torso.desc': string
    'item.armor_wyvern_bone_legs.desc': string
    'item.block_common.desc': string
    'item.block_destruction.desc': string
    'item.block_burning.desc': string
    'item.block_magnet.desc': string
    'item.block_elasticity.desc': string
    'item.block_water.desc': string
    'item.block_air.desc': string
    'item.block_force_field.desc': string
    'item.consumable_flask_small.desc': string
    'item.consumable_flask.desc': string
    'item.consumable_flask_large.desc': string
    'item.material_stone.desc': string
    'item.key_rusted.desc': string
    'item.key_stormveil_rusty.desc': string
    'item.key_stormveil_tower.desc': string
    'item.key_stormveil_undercroft.desc': string
}

export type DescribedItemId = keyof ItemDescriptionLocale extends `item.${infer Id}.desc` ? Id : never

export const itemDescriptionsZh: ItemDescriptionLocale = {
    'item.weapon_short_sword.desc': '剑身短窄，贴近对手时也能迅速出剑。',
    'item.weapon_long_sword.desc': '剑身与剑柄分量相称，单手挥砍也容易收势。',
    'item.weapon_heavy_sword.desc': '宽厚的剑刃需要双手带动，挥开后势大力沉。',
    'item.weapon_spear.desc': '长杆尽头是一枚锐利的枪尖，适合隔着一段距离刺击。',
    'item.weapon_war_hammer.desc': '沉重的锤头将整次挥击的力道集中在一处。',
    'item.weapon_dual_axe.desc': '短柄便于单手抡动，也能左右手各持一把。',
    'item.weapon_shield_small.desc': '轻巧的小盾，格开来袭的兵刃后还能顺势撞击。',
    'item.weapon_shield_medium.desc': '盾面足以护住胸腹，边缘包着一道结实的护条。',
    'item.weapon_shield_large.desc': '宽大的盾牌，举起时能将大半个身子藏在后面。',
    'item.weapon_longbow.desc': '弓臂修长，拉满弓弦再松手，箭矢便疾射而出。',
    'item.weapon_crossbow.desc': '弩机扣住绷紧的弦，轻压扳机便能射出短矢。',
    'item.weapon_shotgun.desc': '一枪射出多枚弹丸，离得越近，弹丸落点越集中。',
    'item.weapon_staff.desc': '施法者惯用的长杖，魔力在杖端聚成一团亮光。',
    'item.weapon_magic_wand.desc': '细小的杖尖能聚拢魔力，蓄势后再将它释放。',
    'item.weapon_throwing_axe.desc': '斧头比握柄重得多，脱手后翻转着飞向目标。',
    'item.weapon_grenade.desc': '投出后会猛烈爆炸，波及落点附近的敌人。',
    'item.weapon_molotov.desc': '瓶中装满了引火的油液，摔碎后火焰便向四周蔓延。',
    'item.weapon_throwing_dart.desc': '小巧的尖镖，捏住尾端就能掷出。',
    'item.weapon_wolf_claw_blade.desc': '沿狼的前爪向外伸出的利刃，扑击时刃尖先至。',
    'item.weapon_wolf_short_sword.desc': '适合狼衔在齿间的短剑，转头便能划过近身的敌人。',
    'item.weapon_wolf_long_sword.desc': '狼咬紧剑柄甩动头颈，长刃便能扫过身前。',
    'item.weapon_wyvern_wing_blade.desc': '紧贴飞龙翼爪的刃片，随双翼横扫而过。',
    'item.item_breath_fireball.desc': '喷出一团炽热的火球，命中时炸开。',
    'item.item_breath_lightning.desc': '吐出一道电光，击中敌人后会跃向附近的其他目标。',
    'item.item_breath_laser.desc': '将吐息凝成一道光束，能贯穿一线上的多个敌人。',
    'item.armor_cloth_cap.desc': '几层软布缝成的小帽，帽沿刚好盖住额头。',
    'item.armor_iron_helmet.desc': '厚铁打成的头盔，圆弧形的盔顶能挡住迎头劈下的刀锋。',
    'item.armor_mage_hood.desc': '宽松的兜帽遮住两鬓，法师常将它拉低到眉间。',
    'item.armor_cloth_vest.desc': '贴身的布衣，肩背处留足了活动的余地。',
    'item.armor_iron_plate.desc': '胸前覆着整片铁板，分量沉甸甸地压在肩上。',
    'item.armor_leather_armor.desc': '厚皮裁成的胸甲，穿久了会顺着身体的轮廓弯曲。',
    'item.armor_mage_robe.desc': '宽大的长袍垂过腰际，施法时衣摆随身而动。',
    'item.armor_scale_mail.desc': '小甲片像鱼鳞一样层层相叠，弯腰时能彼此错开。',
    'item.armor_cloth_bracers.desc': '紧紧缠在腕间的厚布，隔开皮肤和粗糙的握柄。',
    'item.armor_iron_bracers.desc': '弧形铁片扣在前臂外侧，护住握剑的手腕。',
    'item.armor_battle_bracers.desc': '为近身搏斗打造的臂甲，迎敌的一面格外厚实。',
    'item.armor_mage_wraps.desc': '法师束在手腕上的护带，层层缠绕，指节仍能自如活动。',
    'item.armor_cloth_pants.desc': '质地轻软的长裤，膝部略宽，便于迈开步子。',
    'item.armor_iron_greaves.desc': '两片长铁甲沿着胫骨向下延伸，护住小腿正面。',
    'item.armor_mage_leggings.desc': '穿在法袍下的护腿，贴合腿形，不易绊住衣摆。',
    'item.armor_swift_boots.desc': '一双适合长途奔跑的轻靴，穿上后步子更快，也更省力。',
    'item.armor_wind_boots.desc': '风托住足底，让穿戴者能在空中再跃一次，也能缓和坠地的冲击。',
    'item.armor_leather_cap.desc': '厚皮缝成的帽子，边沿加厚，护住额角。',
    'item.armor_leather_bracers.desc': '鞣过的皮革紧裹前臂，屈腕时仍有几分弹性。',
    'item.armor_leather_legs.desc': '沿小腿包扎的皮护具，磨损最重的地方是两侧的系带。',
    'item.armor_scale_helm.desc': '细密的鳞片从盔顶向下铺开，层层护住头侧。',
    'item.armor_scale_bracers.desc': '窄小的鳞片顺着手臂排列，挥动时轻轻作响。',
    'item.armor_scale_legs.desc': '鳞片沿腿侧交叠，膝弯处留有屈伸的余地。',
    'item.armor_stone_helm.desc': '厚重的石盔，内壁凿出恰好容纳头颅的弧面。',
    'item.armor_stone_plate.desc': '一块厚石板护在胸前，边角已磨得圆钝。',
    'item.armor_stone_bracers.desc': '石质臂甲贴合前臂，粗糙的外壁上留着凿痕。',
    'item.armor_stone_legs.desc': '沉重的石甲包住小腿，每迈一步都能感到它的分量。',
    'item.limb_skeleton_head.desc': '一颗裸露的头骨，空洞的眼窝深陷在眉骨下。',
    'item.limb_skeleton_arms.desc': '细长的臂骨以关节相连，手指只剩一节节白骨。',
    'item.limb_skeleton_body.desc': '脊骨支撑着空荡荡的胸腔，肋骨间透得过光。',
    'item.limb_skeleton_legs.desc': '膝骨下方伸出细长的小腿骨，骨节清晰可见。',
    'item.limb_orc_head.desc': '宽阔的兽人面孔，眉骨突出，下颌厚实。',
    'item.limb_orc_arms.desc': '粗壮的手臂从肩头隆起，手掌宽大。',
    'item.limb_orc_body.desc': '兽人的胸膛宽厚，腰腹结实。',
    'item.limb_orc_legs.desc': '粗壮的双腿稳稳撑住身躯，脚掌宽厚。',
    'item.limb_elf_head.desc': '精灵的面容清瘦，两耳向上收成尖角。',
    'item.limb_elf_arms.desc': '修长的手臂，腕骨纤细，手指灵巧。',
    'item.limb_elf_body.desc': '肩背窄而挺拔，腰身的线条平缓收紧。',
    'item.limb_elf_legs.desc': '双腿细长，膝踝的轮廓分明。',
    'item.armor_wolf_head_guard.desc': '贴合狼额的皮护具，避开了耳根和口鼻。',
    'item.armor_wolf_hide.desc': '一整张厚皮裹住狼的胸背，两侧留出前腿活动的空间。',
    'item.armor_wolf_leg_wraps.desc': '缠在狼腿上的皮带，紧贴小腿，便于奔跑。',
    'item.armor_wolf_claw_guard.desc': '护在狼爪背面的皮甲，利爪仍能从前端探出。',
    'item.armor_wolf_bone_head.desc': '弧形骨片覆在狼额上，边缘沿两颊向下延伸。',
    'item.armor_wolf_bone_torso.desc': '一排排骨片沿狼的背脊向两肋弯曲，像第二副肋骨。',
    'item.armor_wolf_bone_legs.desc': '细长的骨甲绑在狼腿外侧，避开膝弯。',
    'item.armor_wolf_bone_claw.desc': '浅色骨片贴住狼爪，尖端顺着趾骨向前伸出。',
    'item.armor_horse_head_armor.desc': '长面甲沿马额垂到鼻梁，两侧给眼睛留出了空隙。',
    'item.armor_horse_barding.desc': '包覆马匹胸腹与背部的重甲，两侧随步伐轻轻摆动。',
    'item.armor_horse_hoof_shoes.desc': '沿马蹄边缘打弯的铁条，落在石路上铿锵作响。',
    'item.armor_horse_leg_guards.desc': '铁甲沿马腿分段包覆，关节处留有空隙。',
    'item.armor_horse_leather_head.desc': '柔韧的皮面甲，顺着马脸收窄，在鼻梁上贴紧。',
    'item.armor_horse_leather_torso.desc': '厚皮制成的马甲，从胸前一直包到两肋。',
    'item.armor_horse_leather_legs.desc': '马腿上的皮护具，系带绕过腿后，将皮片牢牢固定。',
    'item.armor_wyvern_head_crest.desc': '贴着飞龙头顶隆起的甲冠，前缘护住眉骨。',
    'item.armor_wyvern_scale_plate.desc': '宽大的鳞甲盖住飞龙胸腹，甲片顺着肋骨向两侧排开。',
    'item.armor_wyvern_wing_guards.desc': '沿翼骨固定的护甲，展开双翼时也能护住翼根。',
    'item.armor_wyvern_tail_spikes.desc': '尾甲上竖起一列尖棘，随长尾一同摆动。',
    'item.armor_wyvern_leg_guards.desc': '重叠的鳞片包住飞龙双腿，膝部留出弯折的余地。',
    'item.armor_wyvern_bone_head.desc': '骨白的护甲沿龙首向后延伸，在额前合拢。',
    'item.armor_wyvern_bone_tail.desc': '一节节骨甲套在尾上，从尾根向尾尖逐渐变细。',
    'item.armor_wyvern_bone_wing.desc': '细长的骨片沿翼骨排列，让开了柔软的翼膜。',
    'item.armor_wyvern_bone_torso.desc': '弯曲的骨板拼成胸甲，护住飞龙两翼之间的背脊。',
    'item.armor_wyvern_bone_legs.desc': '粗厚的骨甲包住龙腿，边缘磨得光滑。',
    'item.block_common.desc': '结实方正，能一块块垒成矮墙。',
    'item.block_destruction.desc': '表面布满细缝，反复敲击会碎成小块。',
    'item.block_burning.desc': '经不起猛烈撞击，一旦起火便会逐渐烧尽。',
    'item.block_magnet.desc': '靠近的金属物件会被它吸引。',
    'item.block_elasticity.desc': '用力挤压时会凹陷，松开后又弹回原样。',
    'item.block_water.desc': '一汪清水，没入其中便能感到水的浮力。',
    'item.block_air.desc': '一股持续吹拂的风，能把闯入风中的物体推开。',
    'item.block_force_field.desc': '踏入其中，便能感到一股无形的力量将身体拉向一侧。',
    'item.consumable_flask_small.desc': '一小瓶回复药，适合治疗轻伤。',
    'item.consumable_flask.desc': '一瓶回复药，喝下后能恢复生命。',
    'item.consumable_flask_large.desc': '装得满满的一大瓶回复药，伤势严重时尤其管用。',
    'item.material_stone.desc': '一块坚实的石料，常用来砌墙铺路。',
    'item.key_rusted.desc': '齿槽里积满铁锈，或许还能打开某扇旧门。',
    'item.key_stormveil_rusty.desc': '城墙暗室里遗留的厚重铁匙，能打开内城的锁门。',
    'item.key_stormveil_tower.desc': '一把黄铜钥匙，能打开钟塔和内城藏宝室的门。',
    'item.key_stormveil_undercroft.desc': '城堡之主随身携带的钥匙，能打开王座后通往崖底的密道。',
}

export const itemDescriptionsEn: ItemDescriptionLocale = {
    'item.weapon_short_sword.desc': 'A short, narrow blade that draws quickly in close quarters.',
    'item.weapon_long_sword.desc': 'A well-balanced sword, easy to bring back to guard with one hand.',
    'item.weapon_heavy_sword.desc': 'A broad blade that takes both hands to swing and carries its weight through the blow.',
    'item.weapon_spear.desc': 'A keen point on a long shaft keeps foes at a distance.',
    'item.weapon_war_hammer.desc': 'The heavy head concentrates the force of a swing into a single crushing blow.',
    'item.weapon_dual_axe.desc': 'A short haft leaves the other hand free for a second axe.',
    'item.weapon_shield_small.desc': 'A light shield for turning aside a blade and following up with a bash.',
    'item.weapon_shield_medium.desc': 'A sturdy rim frames a shield broad enough to cover the chest and belly.',
    'item.weapon_shield_large.desc': 'A broad shield that shelters much of the body when raised.',
    'item.weapon_longbow.desc': 'Long limbs bend under a full draw and spring back to send an arrow flying.',
    'item.weapon_crossbow.desc': 'A catch holds the string taut until a squeeze of the trigger looses the bolt.',
    'item.weapon_shotgun.desc': 'A single shot scatters pellets that strike close together at short range.',
    'item.weapon_staff.desc': 'A long staff that gathers magic into a bright orb at its tip.',
    'item.weapon_magic_wand.desc': 'A slender wand that gathers power at its tip before releasing it.',
    'item.weapon_throwing_axe.desc': 'Its heavy head sends the axe tumbling end over end toward its mark.',
    'item.weapon_grenade.desc': 'Bursts after a throw, catching enemies near the blast.',
    'item.weapon_molotov.desc': 'The bottle breaks on impact, spilling burning oil around it.',
    'item.weapon_throwing_dart.desc': 'A slim, pointed dart thrown with a flick of the wrist.',
    'item.weapon_wolf_claw_blade.desc': 'Blades extend beyond the front claws of a wolf and strike first in a pounce.',
    'item.weapon_wolf_short_sword.desc': 'A short sword held between a wolf’s teeth for quick slashes at close range.',
    'item.weapon_wolf_long_sword.desc': 'A wolf grips the hilt in its jaws and sweeps the long blade across its path.',
    'item.weapon_wyvern_wing_blade.desc': 'Blades fitted to the wing claws sweep outward with each stroke of the wings.',
    'item.item_breath_fireball.desc': 'Spit a blazing ball of fire that explodes on impact.',
    'item.item_breath_lightning.desc': 'Breathe a bolt of lightning that arcs from the first foe to others nearby.',
    'item.item_breath_laser.desc': 'Focus breath into a narrow beam that pierces several enemies in a line.',
    'item.armor_cloth_cap.desc': 'A soft cap sewn from layers of cloth, its brim just covering the brow.',
    'item.armor_iron_helmet.desc': 'A rounded iron helm made to turn a downward cut.',
    'item.armor_mage_hood.desc': 'A loose hood that mages often draw low over the brow.',
    'item.armor_cloth_vest.desc': 'A cloth tunic cut to leave the shoulders free.',
    'item.armor_iron_plate.desc': 'A solid iron breastplate that rests heavily on the shoulders.',
    'item.armor_leather_armor.desc': 'A thick leather cuirass that moulds to its wearer over time.',
    'item.armor_mage_robe.desc': 'A flowing robe that sways with each gesture of a spell.',
    'item.armor_scale_mail.desc': 'Small overlapping scales slide past one another as the wearer bends.',
    'item.armor_cloth_bracers.desc': 'Thick bands of cloth wrap snugly around the wrists.',
    'item.armor_iron_bracers.desc': 'Curved iron plates shield the outside of the forearms and wrists.',
    'item.armor_battle_bracers.desc': 'Bracers reinforced along the striking edge for close combat.',
    'item.armor_mage_wraps.desc': 'Wrist wraps wound in layers that leave the fingers free to cast spells.',
    'item.armor_cloth_pants.desc': 'Soft trousers with room at the knees for a long stride.',
    'item.armor_iron_greaves.desc': 'Long iron plates follow the shins to guard the lower legs.',
    'item.armor_mage_leggings.desc': 'Close-fitting leggings that sit neatly beneath a robe.',
    'item.armor_swift_boots.desc': 'Light boots for long runs. They quicken the stride and ease the strain of sprinting.',
    'item.armor_wind_boots.desc': 'A gust underfoot allows another jump in midair and softens the impact of a fall.',
    'item.armor_leather_cap.desc': 'A leather cap with a reinforced edge around the temples.',
    'item.armor_leather_bracers.desc': 'Tanned leather guards the forearms and gives a little as the wrists bend.',
    'item.armor_leather_legs.desc': 'Leather leg guards held in place by well-worn side straps.',
    'item.armor_scale_helm.desc': 'Rows of scales run down from the crown to guard the sides of the head.',
    'item.armor_scale_bracers.desc': 'Narrow scales line the forearms and rattle softly with each swing.',
    'item.armor_scale_legs.desc': 'Overlapping scales guard the legs while leaving the knees free to bend.',
    'item.armor_stone_helm.desc': 'A weighty stone helm hollowed to fit the skull.',
    'item.armor_stone_plate.desc': 'A thick slab of stone with worn edges guards the chest.',
    'item.armor_stone_bracers.desc': 'Stone guards shaped to the forearms, still rough with chisel marks.',
    'item.armor_stone_legs.desc': 'Heavy stone guards whose weight is felt with every step.',
    'item.limb_skeleton_head.desc': 'A bare skull with hollow sockets beneath the brow.',
    'item.limb_skeleton_arms.desc': 'Slender arm bones ending in long, bare finger bones.',
    'item.limb_skeleton_body.desc': 'A spine supports an empty rib cage that lets the light through.',
    'item.limb_skeleton_legs.desc': 'Long shin bones extend from sharply defined knees.',
    'item.limb_orc_head.desc': 'A broad orc face with a heavy brow and a powerful jaw.',
    'item.limb_orc_arms.desc': 'Thick arms with broad shoulders and wide palms.',
    'item.limb_orc_body.desc': 'A broad orc chest above a sturdy waist.',
    'item.limb_orc_legs.desc': 'Stout legs that plant broad feet firmly on the ground.',
    'item.limb_elf_head.desc': 'A slender elven face framed by pointed ears.',
    'item.limb_elf_arms.desc': 'Long arms with slender wrists and nimble fingers.',
    'item.limb_elf_body.desc': 'A slim, upright torso tapering gently at the waist.',
    'item.limb_elf_legs.desc': 'Long, slender legs with finely shaped knees and ankles.',
    'item.armor_wolf_head_guard.desc': 'A leather guard fitted to the brow, leaving the ears and muzzle clear.',
    'item.armor_wolf_hide.desc': 'A thick hide covers the chest and back without binding the forelegs.',
    'item.armor_wolf_leg_wraps.desc': 'Leather strips bound close to the lower legs for running.',
    'item.armor_wolf_claw_guard.desc': 'Leather covers the tops of the paws, leaving the claws exposed.',
    'item.armor_wolf_bone_head.desc': 'A curved bone plate covers the brow and follows the cheeks.',
    'item.armor_wolf_bone_torso.desc': 'Bone plates curve from the spine around the flanks like a second rib cage.',
    'item.armor_wolf_bone_legs.desc': 'Narrow bone splints guard the outside of the legs without covering the joints.',
    'item.armor_wolf_bone_claw.desc': 'Pale bone caps follow the toes to points beyond the paws.',
    'item.armor_horse_head_armor.desc': 'A long chamfron runs from brow to nose, leaving both eyes clear.',
    'item.armor_horse_barding.desc': 'Heavy barding wraps the chest and back, shifting against the flanks with each step.',
    'item.armor_horse_hoof_shoes.desc': 'Iron shoes curved to the hooves ring against stone roads.',
    'item.armor_horse_leg_guards.desc': 'Sections of iron guard the legs with gaps at the joints.',
    'item.armor_horse_leather_head.desc': 'A supple leather face guard that narrows over the bridge of the nose.',
    'item.armor_horse_leather_torso.desc': 'Thick leather barding wraps from the chest around both flanks.',
    'item.armor_horse_leather_legs.desc': 'Straps behind the legs hold these leather guards in place.',
    'item.armor_wyvern_head_crest.desc': 'A raised crest follows the skull and shields the brow.',
    'item.armor_wyvern_scale_plate.desc': 'Broad scales fan out along the ribs to cover the breast and belly.',
    'item.armor_wyvern_wing_guards.desc': 'Guards fixed along the wing bones protect the roots even at full span.',
    'item.armor_wyvern_tail_spikes.desc': 'A row of spikes rises along the armour and swings with the tail.',
    'item.armor_wyvern_leg_guards.desc': 'Overlapping scales guard both legs while leaving the knees free to bend.',
    'item.armor_wyvern_bone_head.desc': 'Pale bone plates meet over the brow and extend along the skull.',
    'item.armor_wyvern_bone_tail.desc': 'Segments of bone armour taper from the base of the tail to its tip.',
    'item.armor_wyvern_bone_wing.desc': 'Slender bone splints follow the wing bones and leave the membranes free.',
    'item.armor_wyvern_bone_torso.desc': 'Curved bone plates shield the breast and the spine between the wings.',
    'item.armor_wyvern_bone_legs.desc': 'Thick bone plates with polished edges wrap around the legs.',
    'item.block_common.desc': 'A sturdy block that stacks neatly into a low wall.',
    'item.block_destruction.desc': 'Fine cracks cover the surface. Repeated blows break it apart.',
    'item.block_burning.desc': 'A hard blow sets it alight and the flames slowly consume it.',
    'item.block_magnet.desc': 'Pulls nearby metal objects toward it.',
    'item.block_elasticity.desc': 'Gives under pressure and springs back when released.',
    'item.block_water.desc': 'A pool of clear water that buoys those who enter it.',
    'item.block_air.desc': 'A steady wind pushes objects caught in its path.',
    'item.block_force_field.desc': 'An unseen force pulls at anything that enters its reach.',
    'item.consumable_flask_small.desc': 'A small dose of healing draught for minor wounds.',
    'item.consumable_flask.desc': 'A flask of healing draught that restores health when drunk.',
    'item.consumable_flask_large.desc': 'A generous flask of healing draught for serious wounds.',
    'item.material_stone.desc': 'Solid stone commonly used for walls and paving.',
    'item.key_rusted.desc': 'Rust fills the teeth of this key. It might still open an old door.',
    'item.key_stormveil_rusty.desc': 'A heavy iron key from a hidden chamber in the ramparts. Opens the inner gate.',
    'item.key_stormveil_tower.desc': 'A brass key to the bell tower and the inner treasury.',
    'item.key_stormveil_undercroft.desc': 'The castle lord’s key opens the passage behind the throne to the foot of the cliff.',
}
