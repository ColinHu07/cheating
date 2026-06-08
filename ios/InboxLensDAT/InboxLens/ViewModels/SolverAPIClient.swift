import Foundation

struct SolverAPIClient {
  let baseURL: URL

  init(baseURL: URL) {
    self.baseURL = baseURL
  }

  func solveSnapshot(jpegData: Data) async throws -> SolveSnapshotResponse {
    let endpoint = baseURL.appending(path: "api/v1/solve-snapshot")
    var request = URLRequest(url: endpoint)
    request.httpMethod = "POST"
    request.timeoutInterval = 45

    let boundary = "solver-\(UUID().uuidString)"
    request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
    request.httpBody = multipartBody(boundary: boundary, imageData: jpegData)

    let (data, response) = try await URLSession.shared.data(for: request)
    guard let httpResponse = response as? HTTPURLResponse else {
      throw SolverAPIError.invalidResponse
    }

    guard (200..<300).contains(httpResponse.statusCode) else {
      if let decoded = try? JSONDecoder().decode(SolveSnapshotResponse.self, from: data) {
        return decoded
      }
      throw SolverAPIError.http(status: httpResponse.statusCode)
    }

    return try JSONDecoder().decode(SolveSnapshotResponse.self, from: data)
  }

  private func multipartBody(boundary: String, imageData: Data) -> Data {
    var data = Data()
    data.appendString("--\(boundary)\r\n")
    data.appendString("Content-Disposition: form-data; name=\"image\"; filename=\"snapshot.jpg\"\r\n")
    data.appendString("Content-Type: image/jpeg\r\n\r\n")
    data.append(imageData)
    data.appendString("\r\n--\(boundary)--\r\n")
    return data
  }
}

enum SolverAPIError: LocalizedError {
  case invalidBaseURL
  case invalidResponse
  case http(status: Int)

  var errorDescription: String? {
    switch self {
    case .invalidBaseURL:
      return "Backend URL is invalid."
    case .invalidResponse:
      return "Backend returned an invalid response."
    case .http(let status):
      return "Backend returned HTTP \(status)."
    }
  }
}

private extension Data {
  mutating func appendString(_ string: String) {
    append(Data(string.utf8))
  }
}
