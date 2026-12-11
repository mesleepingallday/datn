/**
 * TEMPORARY component gallery (deleted in T14): every kit component and variant, rendered once
 * in light and once in dark through SchemeScope (the app itself stays light until dark mode is
 * enabled). Sample content is Vietnamese to exercise the diacritics; labels are for developers.
 */
import {
  ArrowUpDown,
  House,
  Info,
  Languages,
  Map as MapIcon,
  Moon,
  Palette,
  RotateCcw,
  Search,
  Server,
  Settings,
  Sun,
  SunMoon,
  Trash2,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { Circle } from 'react-native-svg';
import { ArchShape } from '../src/components/brand/ArchShape';
import { Mascot } from '../src/components/mascot/Mascot';
import { BOL_POSES, bolGlyph, sceneSources, type MascotPose } from '../src/components/mascot/sources';
import { EmptyView, ErrorView, LoadingView } from '../src/components/StateViews';
import { Button } from '../src/components/ui/button';
import { Card } from '../src/components/ui/card';
import { Chip, Tag } from '../src/components/ui/chip';
import { Divider } from '../src/components/ui/divider';
import { Icon } from '../src/components/ui/icon';
import { Input } from '../src/components/ui/input';
import { InsetGroup, ListRow } from '../src/components/ui/list';
import { Content, contentClassName, Screen } from '../src/components/ui/screen';
import { ScreenHeader } from '../src/components/ui/screen-header';
import { Segmented } from '../src/components/ui/segmented';
import { Tap } from '../src/components/ui/tap';
import { Text, type TextVariant } from '../src/components/ui/text';
import { Textarea } from '../src/components/ui/textarea';
import { SchemeScope, useTheme } from '../src/design/theme';
import type { Scheme } from '../src/design/scheme';
import { useBreakpoint } from '../src/hooks/useBreakpoint';
import { ApiError } from '../src/lib/api';
import { atLeast } from '../src/lib/breakpoints';
import { cn } from '../src/lib/utils';
import { formatKm } from '../src/lib/line-diagram';
import { LineDiagram } from '../src/components/line/LineDiagram';
import { LocatorBar } from '../src/components/line/LocatorBar';
import { RouteLine } from '../src/components/line/RouteLine';
import { DayDivider, RailRow, type RailDot, type RailSeg } from '../src/components/line/TimelineRail';
import { Sheet } from '../src/components/ui/sheet';
import { Skeleton } from '../src/components/ui/skeleton';
import { Time } from '../src/components/ui/time';
import { TrainStub } from '../src/components/ui/train-stub';
import { WeekStrip } from '../src/components/ui/week-strip';
import { useFabLift } from '../src/state/fab-lift';
import { useNetwork } from '../src/state/queries';
import { useSettings } from '../src/state/settings';

const noop = () => {};

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
        {note ? (
          <Text variant="footnote" className="text-ink-2">
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A small developer caption under a specimen. */
function Label({ children }: { children: string }) {
  return (
    <Text variant="caption" className="text-ink-2">
      {children}
    </Text>
  );
}

const TYPE: { variant: TextVariant; sample: string; spec: string }[] = [
  { variant: 'largeTitle', sample: 'Hôm nay đi đâu?', spec: 'largeTitle 34/41 bold, max scale 1.2' },
  { variant: 'title', sample: 'Hà Nội → Đà Nẵng', spec: 'title 22/28 semibold, max scale 1.3' },
  { variant: 'headline', sample: 'Thống Nhất SE3', spec: 'headline 17/22 semibold' },
  { variant: 'body', sample: 'Giờ tàu Bắc – Nam, tra là có.', spec: 'body 16/24 regular' },
  { variant: 'footnote', sample: 'Giờ đến ước tính: ga đến chỉ công bố giờ đi.', spec: 'footnote 13/18 regular' },
  { variant: 'caption', sample: 'Nhanh nhất', spec: 'caption 12/16 medium' },
];

function TypeSection() {
  return (
    <Section title="Text" note="Variants of the type scale; colour by className.">
      <View className="gap-4">
        {TYPE.map((x) => (
          <View key={x.variant} className="gap-0.5">
            <Text variant={x.variant}>{x.sample}</Text>
            <Label>{x.spec}</Label>
          </View>
        ))}
      </View>
      <Card className="gap-1">
        <Text>Ink: chữ chính</Text>
        <Text className="text-ink-2">Ink 2: chữ phụ</Text>
        <Text variant="title" className="text-ink-3">
          Ink 3: chữ lớn, gợi ý
        </Text>
        <Text className="text-go">Go: liên kết, hành động</Text>
        <Text className="text-danger">Danger: lỗi, luôn kèm biểu tượng</Text>
      </Card>
    </Section>
  );
}

function ButtonSection() {
  return (
    <Section title="Button" note="48 dp (md) or 52 dp (lg); hover, pressed and a go focus ring on web.">
      <View className="flex-row flex-wrap gap-3">
        <Button className="self-start" label="Tìm tàu" onPress={noop} />
        <Button className="self-start" variant="secondary" label="Để sau" onPress={noop} />
        <Button className="self-start" variant="ghost" label="Xem trên bản đồ" onPress={noop} />
        <Button className="self-start" variant="destructive" label="Xóa lịch sử" onPress={noop} />
      </View>
      <Button size="lg" icon={Search} label="Tìm tàu" onPress={noop} />
      <Button variant="secondary" size="lg" label="Mở dsvn.vn" onPress={noop} />
      <View className="flex-row flex-wrap gap-3">
        <Button className="self-start" label="Tìm tàu" loading onPress={noop} />
        <Button className="self-start" variant="secondary" label="Thử lại" loading onPress={noop} />
        <Button className="self-start" label="Tìm tàu" disabled onPress={noop} />
        <Button className="self-start" variant="secondary" icon={RotateCcw} label="Thử lại" disabled onPress={noop} />
      </View>
      <View className="flex-row flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" icon={Settings} accessibilityLabel="Cài đặt" onPress={noop} />
        <Button variant="secondary" size="icon" icon={ArrowUpDown} accessibilityLabel="Đổi chiều" onPress={noop} />
        <Button size="icon" icon={Search} accessibilityLabel="Tìm" onPress={noop} />
        <Label>icon: 48 round</Label>
      </View>
    </Section>
  );
}

function FieldSection() {
  const [query, setQuery] = useState('Hue');
  const [url, setUrl] = useState('');
  return (
    <Section title="Input, Textarea" note="Surface-2 fill; a go edge while focused, danger with an error.">
      <Input
        icon={Search}
        value={query}
        onChangeText={setQuery}
        onClear={() => setQuery('')}
        placeholder="Tìm ga, ví dụ Huế"
        autoCorrect={false}
      />
      <Input label="Địa chỉ máy chủ" value={url} onChangeText={setUrl} placeholder="http://192.168.1.5:3000" />
      <Input
        label="Địa chỉ máy chủ"
        value="192.168.1.5"
        onChangeText={noop}
        error="Địa chỉ không hợp lệ. Hãy nhập địa chỉ bắt đầu bằng http:// hoặc https://."
      />
      <Textarea placeholder="Hỏi Bol: tàu đêm nào đi Huế mai?" />
    </Section>
  );
}

function ChipSection() {
  const [day, setDay] = useState('mai');
  const [night, setNight] = useState(true);
  const days = [
    { k: 'nay', label: 'Hôm nay' },
    { k: 'mai', label: 'Ngày mai' },
    { k: 't7', label: 'Thứ Bảy' },
  ];
  return (
    <Section title="Chip, Tag" note="Chips: 40 dp + 4 dp hit slop. Selected adds a check. Tags are static.">
      <View className="flex-row flex-wrap gap-2">
        {days.map((d) => (
          <Chip key={d.k} label={d.label} selected={day === d.k} onPress={() => setDay(d.k)} />
        ))}
        <Chip label="Tàu đêm" icon={Moon} selected={night} onPress={() => setNight((v) => !v)} />
        <Chip label="Không chọn được" disabled />
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Tag label="Nhanh nhất" />
        <Tag label="Tàu đêm" tone="neutral" icon={Moon} />
      </View>
    </Section>
  );
}

function SegmentedSection() {
  const [view, setView] = useState<'map' | 'line'>('map');
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>('system');
  return (
    <Section title="Segmented" note="Equal segments; the whole 48 dp height is pressable.">
      <Segmented
        accessibilityLabel="Chế độ xem"
        options={[
          { value: 'map', label: 'Bản đồ' },
          { value: 'line', label: 'Sơ đồ tuyến' },
        ]}
        value={view}
        onChange={setView}
      />
      <Segmented
        accessibilityLabel="Giao diện"
        options={[
          { value: 'system', label: 'Hệ thống', icon: SunMoon },
          { value: 'light', label: 'Sáng', icon: Sun },
          { value: 'dark', label: 'Tối', icon: Moon },
        ]}
        value={theme}
        onChange={setTheme}
      />
    </Section>
  );
}

function CardSection() {
  return (
    <Section title="Card" note="Card radius 20, flat; surface with a hairline edge, or inset.">
      <Card className="gap-1">
        <Text variant="headline">Thống Nhất SE3</Text>
        <Text variant="footnote" className="text-ink-2">
          Hà Nội 19:20, đến Đà Nẵng khoảng 07:45 sáng mai.
        </Text>
      </Card>
      <Card onPress={noop} accessibilityLabel="Hà Nội đến Đà Nẵng, xem chuyến" className="flex-row items-center gap-3">
        <View className="flex-1 gap-1">
          <Text variant="headline">Hà Nội → Đà Nẵng</Text>
          <Text variant="footnote" className="text-ink-2">
            Pressable card: hover, pressed, focus ring
          </Text>
        </View>
        <Tag label="Nhanh nhất" />
      </Card>
      <Card variant="inset" className="gap-1">
        <Text variant="headline">Inset</Text>
        <Text variant="footnote" className="text-ink-2">
          Surface-2, for a block inside a surface or sheet.
        </Text>
      </Card>
    </Section>
  );
}

function ListSection() {
  const [lang, setLang] = useState<'vi' | 'en'>('vi');
  return (
    <Section title="InsetGroup, ListRow, Divider" note="Separators start at the row text.">
      <InsetGroup title="Chung" footer="Dữ liệu từ lịch tàu chính thức tại giotaugiave.dsvn.vn.">
        <ListRow icon={Languages} title="Ngôn ngữ" value="Tiếng Việt" onPress={noop} />
        <ListRow icon={Palette} title="Giao diện" value="Hệ thống" onPress={noop} />
        <ListRow icon={RotateCcw} title="Xem lại giới thiệu" tone="go" onPress={noop} chevron={false} />
        <ListRow icon={Info} title="Giới thiệu" subtitle="Phiên bản 0.0.0" />
      </InsetGroup>
      <InsetGroup title="Ngôn ngữ">
        <ListRow title="Tiếng Việt" selected={lang === 'vi'} onPress={() => setLang('vi')} />
        <ListRow title="English" selected={lang === 'en'} onPress={() => setLang('en')} />
      </InsetGroup>
      <InsetGroup title="Nâng cao">
        <ListRow icon={Server} title="Máy chủ" value="192.168.1.5:3000" onPress={noop} />
        <ListRow icon={Trash2} title="Xóa lịch sử tìm kiếm" tone="danger" onPress={noop} chevron={false} />
      </InsetGroup>
      <Card className="gap-3">
        <Text>Divider, full width</Text>
        <Divider />
        <Text>Divider, inset 32</Text>
        <Divider inset={32} />
        <View className="min-h-12 flex-row items-center gap-3">
          <Text>Vertical</Text>
          <Divider vertical />
          <Text>giữa hai mục</Text>
        </View>
      </Card>
    </Section>
  );
}

function HeaderSection() {
  return (
    <Section title="ScreenHeader" note="Back: router.back(), or Home when there is no history.">
      <Card variant="inset" className="py-1">
        <ScreenHeader
          title="Hôm nay đi đâu?"
          actions={<Button variant="ghost" size="icon" icon={Settings} accessibilityLabel="Cài đặt" onPress={noop} />}
        />
        <Label>large + action (Home)</Label>
      </Card>
      <Card variant="inset" className="py-1">
        <ScreenHeader title="Ga Huế" subtitle="Thừa Thiên Huế, mã HUE" back onBack={noop} />
        <Label>large + back + subtitle (Station)</Label>
      </Card>
      <Card variant="inset" className="py-1">
        <ScreenHeader variant="back" title="Hà Nội → Đà Nẵng" subtitle="Thứ Sáu, 12/12" onBack={noop} />
        <Label>back (Results)</Label>
      </Card>
    </Section>
  );
}

const POSES = BOL_POSES.filter((p) => p !== 'avatar');

function MascotSection() {
  const [i, setI] = useState(0);
  return (
    <Section title="Mascot" note="Six poses in one frame (720²), and the avatar crop for small sizes.">
      <View className="flex-row flex-wrap gap-3">
        {POSES.map((p) => (
          <View key={p} className="items-center gap-1">
            <Mascot pose={p} size={96} />
            <Label>{p}</Label>
          </View>
        ))}
      </View>
      <View className="flex-row items-end gap-4">
        {[28, 40, 56, 96].map((s) => (
          <View key={s} className="items-center gap-1">
            <Mascot pose="avatar" size={s} />
            <Label>{`avatar ${s}`}</Label>
          </View>
        ))}
      </View>
      <Card className="flex-row items-center gap-4">
        <Mascot pose={POSES[i] as MascotPose} size={140} label={`Bol: ${POSES[i]}`} />
        <View className="flex-1 gap-2">
          <Text variant="footnote" className="text-ink-2">
            Changing the pose crossfades; Bol stays in place.
          </Text>
          <Button variant="secondary" label="Đổi dáng" onPress={() => setI((n) => (n + 1) % POSES.length)} />
        </View>
      </Card>
    </Section>
  );
}

/** The tab icon use: the arch outline with Bol's eyes, beside lucide icons at the same 24 box. */
function TabSpecimen({ focused, label, children }: { focused: boolean; label: string; children: ReactNode }) {
  return (
    <View className="min-w-16 items-center gap-1">
      <View className={cn('h-8 w-14 items-center justify-center rounded-full', focused && 'bg-go-soft')}>{children}</View>
      <Text variant="caption" className={focused ? 'text-go' : 'text-ink-2'}>
        {label}
      </Text>
    </View>
  );
}

function BolTabIcon({ color }: { color: string }) {
  return (
    <View className="h-6 w-6 items-center justify-center">
      <ArchShape width={18} height={20} color={color} strokeWidth={2} open>
        <Circle cx={6.6} cy={8.6} r={1.5} fill={color} />
        <Circle cx={11.4} cy={8.6} r={1.5} fill={color} />
      </ArchShape>
    </View>
  );
}

function ArchSection({ scheme }: { scheme: Scheme }) {
  const { colors } = useTheme();
  return (
    <Section title="ArchShape" note="A parabola (one quadratic Bézier) in its three uses.">
      <View className="items-center pb-2 pt-1">
        <View style={{ width: 300, height: 340 }}>
          <ArchShape
            width={240}
            height={300}
            baseRadius={28}
            source={sceneSources[scheme === 'dark' ? 'night' : 'day']}
            style={{ position: 'absolute', left: 10, top: 0 }}
          />
          <Mascot pose="wave" size={150} style={{ position: 'absolute', right: -6, bottom: -6 }} />
        </View>
        <Label>{`Onboarding frame: the ${scheme === 'dark' ? 'night' : 'day'} scene clipped, Bol in front`}</Label>
      </View>
      <View className="flex-row flex-wrap items-end justify-around gap-6">
        <View className="items-center gap-2">
          <Tap accessibilityRole="button" accessibilityLabel="Hỏi Bol" onPress={noop} className="rounded-full active:opacity-80">
            <ArchShape width={56} height={60} baseRadius={14} color={colors.go} />
            <View className="absolute inset-0 items-center justify-center pt-3">
              <Image source={bolGlyph} style={{ width: 40, height: 40, tintColor: colors.onGo }} />
            </View>
          </Tap>
          <Label>Chat button silhouette</Label>
        </View>
        <View className="items-center gap-2">
          <View className="flex-row gap-1">
            <TabSpecimen focused={false} label="Trang chủ">
              <Icon as={House} size={24} className="text-ink-2" />
            </TabSpecimen>
            <TabSpecimen focused label="Hỏi Bol">
              <BolTabIcon color={colors.go} />
            </TabSpecimen>
            <TabSpecimen focused={false} label="Bản đồ">
              <Icon as={MapIcon} size={24} className="text-ink-2" />
            </TabSpecimen>
          </View>
          <View className="flex-row gap-1">
            <TabSpecimen focused label="Trang chủ">
              <Icon as={House} size={24} className="text-go" />
            </TabSpecimen>
            <TabSpecimen focused={false} label="Hỏi Bol">
              <BolTabIcon color={colors.ink2} />
            </TabSpecimen>
            <TabSpecimen focused={false} label="Bản đồ">
              <Icon as={MapIcon} size={24} className="text-ink-2" />
            </TabSpecimen>
          </View>
          <Label>Tab icon, active and idle</Label>
        </View>
      </View>
      <View className="flex-row flex-wrap items-end justify-around gap-4">
        {[0.45, 0.65, 0.9, 99].map((r) => (
          <View key={r} className="items-center gap-1">
            <ArchShape width={48} height={60} rise={r} color={colors.bol} />
            <Label>{r === 99 ? 'pure parabola' : r === 0.65 ? 'rise 0.65 (default)' : `rise ${r}`}</Label>
          </View>
        ))}
      </View>
    </Section>
  );
}

function StateSection() {
  return (
    <Section title="StateViews" note="Loading, empty and error; they fill the space they are given.">
      <Card className="h-32 p-0">
        <LoadingView />
      </Card>
      <Card className="min-h-[400px] p-0">
        <EmptyView
          title="Không có chuyến nào hôm nay"
          message="Thử chọn một ngày khác."
          action={{ label: 'Xem ngày mai', onPress: noop }}
        />
      </Card>
      <Card className="min-h-[440px] p-0">
        <ErrorView error={new ApiError(0, 'NETWORK', 'fetch failed')} onRetry={noop} />
      </Card>
      <Card className="min-h-[360px] p-0">
        <ErrorView error={new Error('boom')} onRetry={noop} />
      </Card>
      <Card className="min-h-[300px] p-0">
        <EmptyView message="Không tìm thấy ga phù hợp." />
      </Card>
      <Card className="min-h-[420px] p-0">
        <EmptyView pose="wave" title="Hỏi Bol về giờ tàu" message="Bol trả lời từ lịch tàu chính thức.">
          <View className="flex-row flex-wrap justify-center gap-2">
            {['Tàu đi Huế tối nay', 'Ga Đà Nẵng', 'SE1 dừng ở đâu?'].map((s) => (
              <Chip key={s} label={s} onPress={noop} />
            ))}
          </View>
        </EmptyView>
      </Card>
    </Section>
  );
}

// ---- Kit B (T4): times, stubs, week strip, skeleton, sheet, the line ----

/** HNO→DNA on SE3 (real timetable): dep 19:20, arr ~10:43 next day, 15 h 23 min. */
const SE3_STOPS: { code: string; name: string; time: string; day: number }[] = [
  { code: 'HNO', name: 'Hà Nội', time: '19:20', day: 0 },
  { code: 'PLY', name: 'Phủ Lý', time: '20:24', day: 0 },
  { code: 'NDI', name: 'Nam Định', time: '21:00', day: 0 },
  { code: 'NBI', name: 'Ninh Bình', time: '21:36', day: 0 },
  { code: 'THO', name: 'Thanh Hóa', time: '22:41', day: 0 },
  { code: 'VIN', name: 'Vinh', time: '01:00', day: 1 },
  { code: 'DHO', name: 'Đồng Hới', time: '04:57', day: 1 },
  { code: 'DHA', name: 'Đông Hà', time: '06:38', day: 1 },
  { code: 'HUE', name: 'Huế', time: '07:55', day: 1 },
  { code: 'DNA', name: 'Đà Nẵng', time: '10:43', day: 1 },
];

function TimeSection() {
  return (
    <Section title="Time, TrainStub" note="Fixed slot ≈3.2 em × font scale; ~ has its own gutter, — fits the slot.">
      <View className="gap-1 self-start">
        {[
          { v: '11:11', a: false },
          { v: '07:05', a: true },
          { v: null, a: false },
          { v: '19:20', a: false },
        ].map((x, i) => (
          <View key={i} className="flex-row items-center gap-3">
            <Time value={x.v} approx={x.a} gutter size="timeline" />
            <Time value={x.v} approx={x.a} gutter size="xl" />
            <Time value={x.v} approx={x.a} gutter size="footnote" className="text-ink-2" />
          </View>
        ))}
      </View>
      <View className="flex-row flex-wrap items-center gap-3">
        <TrainStub code="SE3" />
        <TrainStub code="SE1" onPress={noop} />
        <TrainStub code="TN1" size="md" onPress={noop} />
      </View>
    </Section>
  );
}

function WeekSection() {
  const [date, setDate] = useState('2026-12-12');
  return (
    <Section title="WeekStrip" note="14 days from today; two lines per chip; selected is go-soft.">
      <WeekStrip start="2026-12-11" value={date} onChange={setDate} />
      <Label>{date}</Label>
    </Section>
  );
}

function SkeletonSection() {
  return (
    <Section title="Skeleton" note="Surface-2 blocks; a gentle pulse unless reduce motion.">
      <Card className="gap-3">
        <View className="flex-row justify-between">
          <Skeleton width={72} height={28} />
          <Skeleton width={72} height={28} />
        </View>
        <Skeleton height={12} />
        <Skeleton width="45%" height={12} radius="full" />
      </Card>
    </Section>
  );
}

function SheetSection() {
  const [open, setOpen] = useState(false);
  useFabLift(open ? 200 : 0);
  return (
    <Section title="Sheet" note="Modal + Reanimated slide (fade with reduce motion); applies the scheme itself.">
      <Button variant="secondary" className="self-start" label="Mở sheet" onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Đặt vé trên dsvn.vn">
        <View className="gap-4 pb-2">
          <Text className="text-ink-2">SE3, Hà Nội → Đà Nẵng, Thứ Sáu 11/12. Đặt và thanh toán trên trang của Đường sắt Việt Nam.</Text>
          <Button label="Mở dsvn.vn" onPress={() => setOpen(false)} />
        </View>
      </Sheet>
    </Section>
  );
}

function RouteLineSection() {
  return (
    <Section title="RouteLine" note="dep ● ─ duration ─ ● arr: xl in results, sm in route lists.">
      <Card className="gap-4">
        <RouteLine dep="19:20" arr="10:43" arrApprox duration="15h 23m" />
        <RouteLine dep="06:00" arr={null} duration="32h 10m" />
        <RouteLine dep="19:20" arr="10:43" arrApprox duration="15h 23m" size="sm" />
      </Card>
    </Section>
  );
}

function TimelineSection() {
  // SE3 from HNO: board at PLY, alight at HUE, to show the segment, outside stops and a divider.
  const from = 1;
  const to = 8;
  const seg = (i: number): RailSeg => (i >= from && i < to ? 'go' : 'idle');
  return (
    <Section title="TimelineRail" note="RailRow + DayDivider: your segment thick go, the rest hairline.">
      <Card>
        {SE3_STOPS.map((s, i) => {
          const dot: RailDot = i === from ? 'start' : i === to ? 'end' : i > from && i < to ? 'mid' : 'outside';
          const divider = i > 0 && s.day > SE3_STOPS[i - 1]!.day;
          return (
            <View key={s.code}>
              {divider ? <DayDivider label="Thứ Bảy, 12/12" seg={seg(i - 1)} /> : null}
              <RailRow above={i === 0 ? 'none' : seg(i - 1)} below={i === SE3_STOPS.length - 1 ? 'none' : seg(i)} dot={dot}>
                <View className="flex-row items-center gap-3">
                  <Time value={s.time} approx={i === to} gutter size="timeline" className={dot === 'outside' ? 'text-ink-2' : undefined} />
                  <Text variant={dot === 'start' || dot === 'end' ? 'headline' : 'body'} className={cn('flex-1', dot === 'outside' && 'text-ink-2')}>
                    {s.name}
                  </Text>
                </View>
              </RailRow>
            </View>
          );
        })}
      </Card>
    </Section>
  );
}

function LineSection() {
  const { lang } = useSettings();
  const network = useNetwork();
  const [picked, setPicked] = useState('HUE');
  const kmOf = new Map((network.data ?? []).map((s) => [s.code, s.km]));
  const total = Math.max(1, ...kmOf.values());
  const hueKm = kmOf.get('HUE') ?? 688;
  return (
    <Section title="LineDiagram, LocatorBar" note="useNetwork(): every station by km, majors bold, km right; onPick.">
      <Card>
        <LocatorBar
          fraction={hueKm / (network.data ? total : 1726)}
          startLabel="Hà Nội"
          endLabel="Sài Gòn"
          accessibilityLabel={`Huế, km ${formatKm(hueKm, lang)}`}
        />
      </Card>
      <Label>{`Picked: ${picked}`}</Label>
      <Card className="max-h-[480px] p-2">
        {network.isLoading ? (
          <View className="gap-3 p-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={20} />
            ))}
          </View>
        ) : network.data ? (
          <ScrollView nestedScrollEnabled>
            <LineDiagram stations={network.data} onPick={setPicked} selected={picked} disabled={['HNO']} />
          </ScrollView>
        ) : (
          <ErrorView error={network.error} onRetry={() => network.refetch()} />
        )}
      </Card>
    </Section>
  );
}

function Gallery({ scheme }: { scheme: Scheme }) {
  return (
    <View className="gap-10 rounded-sheet border-hairline bg-canvas p-4" style={{ borderWidth: 1 }}>
      <Text variant="headline" className="text-ink-2">
        {scheme === 'dark' ? 'Dark' : 'Light'}
      </Text>
      <TypeSection />
      <ButtonSection />
      <FieldSection />
      <ChipSection />
      <SegmentedSection />
      <CardSection />
      <ListSection />
      <HeaderSection />
      <MascotSection />
      <ArchSection scheme={scheme} />
      <StateSection />
      <TimeSection />
      <WeekSection />
      <SkeletonSection />
      <SheetSection />
      <RouteLineSection />
      <TimelineSection />
      <LineSection />
    </View>
  );
}

export default function KitScreen() {
  const bp = useBreakpoint();
  const sideBySide = atLeast(bp, 'medium');
  return (
    <Screen>
      <Content wide>
        <ScreenHeader variant="back" title="Component kit" subtitle={`Breakpoint: ${bp}`} />
      </Content>
      <ScrollView className="flex-1" contentContainerClassName={cn(contentClassName(true), 'pb-16 pt-2')}>
        <View className={sideBySide ? 'flex-row items-start gap-5' : 'gap-5'}>
          {(['light', 'dark'] as const).map((s) => (
            <SchemeScope key={s} scheme={s} style={sideBySide ? { flex: 1 } : undefined}>
              <Gallery scheme={s} />
            </SchemeScope>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
