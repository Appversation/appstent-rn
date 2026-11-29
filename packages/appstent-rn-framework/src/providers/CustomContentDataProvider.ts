export interface CustomContentDataProvider {
    stringForFieldName(fieldName: string): string | undefined;
}
