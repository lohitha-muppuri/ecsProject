import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import type { HourlyData } from "@/lib/gateData";

interface TrafficChartProps {
  data: HourlyData[];
}

const TrafficChart = ({ data }: TrafficChartProps) => {
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(220 14% 20%)" vertical={false} />
          <XAxis
            dataKey="hour"
            tick={{ fill: "hsl(215 12% 55%)", fontSize: 10, fontFamily: "JetBrains Mono" }}
            tickLine={false}
            axisLine={{ stroke: "hsl(220 14% 20%)" }}
            interval={2}
          />
          <YAxis
            tick={{ fill: "hsl(215 12% 55%)", fontSize: 10, fontFamily: "JetBrains Mono" }}
            tickLine={false}
            axisLine={false}
            width={30}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "hsl(220 18% 12%)",
              border: "1px solid hsl(220 14% 20%)",
              borderRadius: "6px",
              fontFamily: "JetBrains Mono",
              fontSize: 12,
            }}
            labelStyle={{ color: "hsl(210 20% 92%)" }}
          />
          <Bar dataKey="entries" fill="hsl(142 72% 48%)" radius={[3, 3, 0, 0]} name="Entries" />
          <Bar dataKey="exits" fill="hsl(0 72% 52% / 0.6)" radius={[3, 3, 0, 0]} name="Exits" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default TrafficChart;
