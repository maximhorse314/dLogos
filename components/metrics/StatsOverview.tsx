import React from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { UsersIcon, FileTextIcon, PenToolIcon, MousePointerClickIcon, EyeIcon, DollarSignIcon, CoinsIcon } from "lucide-react";

interface StatsOverviewProps {
  totalUsers: number;
  uniqueSigners: number;
  totalPetitions: number;
  profileVisits: number;
  totalAmount: number;
}

export function StatsOverview({
  totalUsers,
  uniqueSigners,
  totalPetitions,
  profileVisits,
  totalAmount,
}: StatsOverviewProps) {
  const stats = [
    {
      title: "Registered Users",
      value: totalUsers,
      description: "Total users on the platform",
      icon: <UsersIcon className="h-5 w-5 text-muted-foreground" />,
      format: (value: number) => value.toLocaleString(),
    },
    {
      title: "Total Signers",
      value: uniqueSigners,
      description: "Unique petition signers",
      icon: <PenToolIcon className="h-5 w-5 text-muted-foreground" />,
      format: (value: number) => value.toLocaleString(),
    },
    {
      title: "Petitions",
      value: totalPetitions,
      description: "Active petitions",
      icon: <FileTextIcon className="h-5 w-5 text-muted-foreground" />,
      format: (value: number) => value.toLocaleString(),
    },

    {
      title: "Total Amount",
      value: totalAmount,
      description: "Total projected donations",
      icon: <DollarSignIcon className="h-5 w-5 text-muted-foreground" />,
      format: (value: number) => `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    },
    {
      title: "Total Revenue",
      value: (totalAmount * 0.05),
      description: "Total projected revenue (5% fee)",
      icon: <CoinsIcon className="h-5 w-5 text-muted-foreground" />,
      format: (value: number) => `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
      {stats.map((stat) => (
        <Card key={stat.title} className="w-full">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
            {stat.icon}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stat.format(stat.value)}</div>
            <p className="text-xs text-muted-foreground">{stat.description}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
} 