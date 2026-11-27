import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import Link from "next/link";

interface Petition {
  id: string;
  title: string;
  signatures: number;
}

interface TopPetitionsTableProps {
  petitions: Petition[];
}

export function TopPetitionsTable({ petitions }: TopPetitionsTableProps) {
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Top 10 Petitions by Signatures</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Petition</TableHead>
              <TableHead className="text-right">Signatures</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {petitions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={2} className="text-center text-muted-foreground">
                  No petitions found
                </TableCell>
              </TableRow>
            ) : (
              petitions.map((petition) => (
                <TableRow key={petition.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/petitions/${petition.id}`}
                      className="hover:text-primary truncate block max-w-[300px]"
                    >
                      {petition.title}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right">{petition.signatures.toLocaleString()}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
} 