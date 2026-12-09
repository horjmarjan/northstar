import { Feather } from '@expo/vector-icons';
import { StyleProp, TextStyle } from 'react-native';
import { colors } from '../lib/theme';

/**
 * One place for every icon in the app.
 *
 * Call it by what the icon MEANS, not what it looks like:
 *   <Icon name="plan" size={22} color={colors.primary} />
 *
 * To swap an icon everywhere it appears, change its Feather name in the
 * map below — nothing else in the app needs to know. Browse the full set
 * of names at https://feathericons.com
 */
const FEATHER: Record<string, React.ComponentProps<typeof Feather>['name']> = {
  plan:       'clipboard',
  supporters: 'message-circle',
  people:     'users',
  timeline:   'clock',
  star:       'star',
  focus:      'target',
  onDeck:     'pause-circle',
  subGoal:    'corner-down-right',
  home:       'home',
  edit:       'edit-2',
  trash:      'trash-2',
  close:      'x',
  check:      'check',
  up:         'chevron-up',
  down:       'chevron-down',
  back:       'chevron-left',
  forward:    'arrow-right',
  expand:     'maximize-2',
  dot:        'circle',
  calendar:   'calendar',
  menu:       'menu',
  grid:       'grid',
  compass:    'compass',
  logout:     'log-out',
};

export type IconName = keyof typeof FEATHER;

interface Props {
  name: IconName;
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
}

export function Icon({ name, size = 18, color = colors.text, style }: Props) {
  return <Feather name={FEATHER[name]} size={size} color={color} style={style} />;
}
