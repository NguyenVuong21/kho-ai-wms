using Npgsql;

/// <summary>Truy vấn tham số hóa ($1, $2...) tới PostgreSQL.</summary>
public class Db(NpgsqlDataSource source)
{
    private NpgsqlCommand Cmd(string sql, object?[] args)
    {
        var c = source.CreateCommand(sql);
        foreach (var a in args) c.Parameters.Add(new NpgsqlParameter { Value = a ?? DBNull.Value });
        return c;
    }
    public async Task<List<Dictionary<string, object?>>> Query(string sql, params object?[] args)
    {
        await using var c = Cmd(sql, args);
        await using var r = await c.ExecuteReaderAsync();
        var rows = new List<Dictionary<string, object?>>();
        while (await r.ReadAsync())
        {
            var row = new Dictionary<string, object?>();
            for (var i = 0; i < r.FieldCount; i++) row[r.GetName(i)] = r.IsDBNull(i) ? null : r.GetValue(i);
            rows.Add(row);
        }
        return rows;
    }
    public async Task<int> Exec(string sql, params object?[] args)
    {
        await using var c = Cmd(sql, args);
        return await c.ExecuteNonQueryAsync();
    }
}
