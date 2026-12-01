import {NativeDateAdapter} from "@angular/material/core";
import {Injectable} from "@angular/core";

@Injectable()
export class CustomDateAdapter extends NativeDateAdapter {
    parse(value: any, parseFormat?: any): Date | null {
        if (typeof value === 'string') {
            // Custom parsing logic to handle both date and time.
            const dateTimeRegex = /^(0[1-9]|[1-2]\d|3[0-1])\/(0[1-9]|1[0-2])\/(\d{4}) ([0-1]\d|2[0-3]):([0-5]\d)$/;
            const match = dateTimeRegex.exec(value);
            if (match) {
                let dayNumberOfMonth =  new Date(Number.parseInt(match[3], 10),  Number.parseInt(match[2], 10), 0).getDate();
                if(dayNumberOfMonth >= Number.parseInt(match[1], 10)) {
                    return new Date(
                        Number.parseInt(match[3], 10),
                        Number.parseInt(match[2], 10) - 1,  // Month is 0-based
                        Number.parseInt(match[1], 10),
                        Number.parseInt(match[4], 10),
                        Number.parseInt(match[5], 10)
                    );
                }
            }
        }
        return null;
    }

    compareDate(first: Date, second: Date): number {
        return (
            this.getYear(first) - this.getYear(second) ||
            this.getMonth(first) - this.getMonth(second) ||
            this.getDate(first) - this.getDate(second) ||
            this.getHours(first) - this.getHours(second) ||
            this.getMinutes(first) - this.getMinutes(second)
        );
    }

    getHours(date: Date): number {
        return date.getHours();
    }

    getMinutes(date: Date): number {
        return date.getMinutes();
    }
}